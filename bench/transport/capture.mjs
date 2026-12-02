import { chromium } from 'playwright';
import { appendFile,mkdir,readFile,writeFile } from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const [base,output,...weatherList]=process.argv.slice(2);
if(!base||!output||!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use a localhost Vite development URL and an output directory.');
const supportedWeather=['noon','sunset','overcast','wet'];
if(weatherList.some(weather=>!supportedWeather.includes(weather)))throw Error('Fixture weather must be noon, sunset, overcast, or wet.');
const experiment=new URLSearchParams(process.env.BIOTA_TRANSPORT_OPTIONS??'');
for(const key of experiment.keys())if(!['screenGI','specularAA','reflections','atmosphere','probe','skyVisibility','wallShadow','roadReflections'].includes(key))throw Error('Unexpected comparison option '+key);
const surround=process.env.BIOTA_TRANSPORT_SURROUND==='1';
const authoredTangents=process.env.BIOTA_TRANSPORT_AUTHORED_TANGENTS==='1'||new URL(base).pathname.replace(/\/$/,'').endsWith('/lab');
const compositeOnly=process.env.BIOTA_TRANSPORT_COMPOSITE_ONLY==='1';
const runtimeOnly=process.env.BIOTA_TRANSPORT_READBACK_ONLY==='1';
const expectedRoot=process.env.BIOTA_TRANSPORT_MATCH;
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const weather of weatherList.length?weatherList:supportedWeather){
  const dir=path.resolve(output,weather);await mkdir(dir,{recursive:true});
  const context=await browser.newContext({viewport:{width:320,height:180},deviceScaleFactor:1});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  const expected=expectedRoot?JSON.parse(await readFile(path.join(expectedRoot,weather,'fixture-signature.json'),'utf8')):null;
  await page.exposeFunction('writeFixtureFile',async(name,data,first)=>{if(!/^[\w.-]+$/.test(name))throw Error('Invalid artifact name');await (first?writeFile:appendFile)(path.join(dir,name),Buffer.from(data,'base64'));});
  await page.goto(base+'/?labCapture=1&labView='+encodeURIComponent(process.env.BIOTA_LAB_VIEW??'overview')+'&labVehicle='+encodeURIComponent(process.env.BIOTA_LAB_VEHICLE??'original')+'&transportFixture=1&quality=high&hideUI=1&freeze=1&time=42&preset=V2&weather='+weather+'&'+experiment);
  await page.waitForFunction(()=>(window.__BIOTA_TRANSPORT__&&window.__BIOTA__?.ready)||document.querySelector('#unsupported')?.hidden===false,null,{timeout:150000});
  const urls=await page.locator('script[src]').evaluateAll(nodes=>nodes.map(n=>n.src));
  const bundles=[];for(const url of urls){const response=await context.request.get(url),bytes=await response.body();bundles.push({url:new URL(url).pathname,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}
  await writeFile(path.join(dir,'source-bundle.json'),JSON.stringify(bundles,null,2));
  const outcome=await page.evaluate(async ({weather,runtimeOnly,compositeOnly,authoredTangents,surround,settings,expected})=>{
   const api=window.__BIOTA_TRANSPORT__;if(!api)throw Error(document.querySelector('#unsupported-message')?.textContent);
   api.stopLoop();
   // Each capture opens a fresh page with the requested weather. Startup has
   // already populated the two PMREMs and applied the instantaneous wetness.
   // Capturing those environments a second time can exhaust GPU upload memory.
   if(api.atmosphere.state.weather!==weather)throw Error('Unexpected initialized fixture weather');
   window.__BIOTA__.setTime(42);
   const {selectLabVehicle,buildTransportFixture,buildTransportSurround,exportFixture,bakeFixtureMaterials}=window.__BIOTA_FIXTURE_TOOLS__;

   if(selectLabVehicle)await selectLabVehicle(api.scene,api.renderer,new URLSearchParams(location.search).get('labVehicle'),api.trafficReflections);
   const {group,audit,sourceRoots}=surround?buildTransportSurround(api.scene,api.camera,weather,authoredTangents):buildTransportFixture(api.scene,api.camera,weather,{authoredTangents});
   const save=async(name,bytes)=>{
    const blob=bytes instanceof Blob?bytes:new Blob([bytes]);
    const chunkBytes=4*1024*1024;
    for(let offset=0;offset<blob.size;offset+=chunkBytes){const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(blob.slice(offset,offset+chunkBytes));});
      await window.writeFixtureFile(name,data,offset===0);}
   };
   const signatureParts=[];
   for(const mesh of group.children)for(const key of ['position','normal','uv','color','bend','tangent']){const a=mesh.geometry.getAttribute(key);if(a)signatureParts.push(a.array.buffer);}
   const digest=await crypto.subtle.digest('SHA-256',await new Blob(signatureParts).arrayBuffer());
   const geometrySHA256=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   if(expected && (expected.geometrySHA256!==geometrySHA256 || JSON.stringify(expected.camera)!==JSON.stringify(api.camera.matrixWorld.toArray()) || JSON.stringify(expected.projection)!==JSON.stringify(api.camera.projectionMatrix.toArray())))throw Error('Fixture geometry or camera differs from reference');
   const materialIds=new Map(),meshMaterials=[],materialInputs=[];
   for(const mesh of group.children){const m=mesh.material;if(!materialIds.has(m)){
    const id=materialInputs.length;materialIds.set(m,id);const maps={};
    for(const key of ['map','roughnessMap','metalnessMap','normalMap','bumpMap','alphaMap','emissiveMap']){const t=m[key];if(!t){maps[key]=null;continue;}t.updateMatrix();maps[key]={name:t.name,colorSpace:t.colorSpace,flipY:t.flipY,matrix:t.matrix.toArray(),wrapS:t.wrapS,wrapT:t.wrapT};}
    materialInputs.push({name:m.name,color:m.color.toArray(),roughness:m.roughness??1,metalness:m.metalness??0,normalScale:m.normalScale?.toArray()??[1,1],opacity:m.opacity,alphaTest:m.alphaTest,ior:m.ior??1.5,clearcoat:m.clearcoat??0,clearcoatRoughness:m.clearcoatRoughness??0,emissive:m.emissive?.toArray()??[0,0,0],maps});}
    meshMaterials.push(materialIds.get(m));}
   await save('fixture-signature.json',new Blob([JSON.stringify({geometrySHA256,materialInputs,meshMaterials,settings,camera:api.camera.matrixWorld.toArray(),projection:api.camera.projectionMatrix.toArray(),weather,materialRoster:audit.selected.map(x=>[x.name,x.material,x.triangles])})]));
   let result={meshes:group.children.length,geometrySHA256};
   if(!runtimeOnly){
    const bakes=await bakeFixtureMaterials(group,api.renderer,save);
    result=await exportFixture(group,api.camera,api.atmosphere,audit,save,bakes);
   }
   if(surround)return result;
   for(const root of sourceRoots)root.visible=false;
   api.scene.add(group);api.trafficReflections?.setDonorSubset(group);if(settings.probe!=='off')api.field?.bind(group);api.atmosphere.skyProjection.value.copy(api.camera.projectionMatrix);
   if(api.captureLinear){
    const layers={};
    // The first pipeline compilation can leave slot zero clear. Warm the actual
    // pass, then fail closed if a physical beauty frame has no positive radiance.
    if(!compositeOnly)await api.captureLinear('beauty-linear');
    for(const view of compositeOnly?[]:['beauty-linear','beauty-opaque','albedo','normals','roughness','direct','indirect','reflections','visibility','emission','coverage']){
     const {data,...meta}=await api.captureLinear(view);
     if(meta.width!==320||meta.height!==180||data.length!==320*180*4||!data.every(Number.isFinite))throw Error('Invalid floating raster '+view);
     if(view==='beauty-linear' && !data.some((v,i)=>i%4<3&&v>.00001))throw Error('Black physical beauty after warming');
     await save(view+'.f32',data.buffer);layers[view]=meta;
    }
    if(api.captureCompositeLinear){const {data,...meta}=await api.captureCompositeLinear();if(data.length!==320*180*4||!data.every(Number.isFinite))throw Error('Invalid pre-tone-map screen transport');await save('beauty-composite.f32',data.buffer);layers['beauty-composite']=meta;}
    await save('runtime-layers.json',new Blob([JSON.stringify(layers,null,2)]));
   }
   api.trafficReflections?.setDonorSubset(null);api.scene.remove(group);return result;
  },{weather,runtimeOnly,compositeOnly,authoredTangents,surround,settings:Object.fromEntries(experiment),expected});
  if(errors.length)throw Error(errors.join('\n').slice(0,1200));
  console.log(weather,JSON.stringify(outcome));await context.close();
 }
}finally{await browser.close()}
