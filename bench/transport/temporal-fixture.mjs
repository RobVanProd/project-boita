/** Compare integrated primary pixel footprints with the production temporal resolve.
 * Requires the gated loopback fixture build and its already exported input hashes.
 */
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {installGPUTimestamps} from './world-timestamps.mjs';

const [base,input,output,...requestedWeathers]=process.argv.slice(2);
const timeGPU=process.env.BIOTA_TEMPORAL_GPU==='1';
const captureProperties=process.env.BIOTA_TEMPORAL_PROPERTIES==='1';
const allowed=['noon','sunset','overcast','wet'];
if(requestedWeathers.some(w=>!allowed.includes(w)))throw Error('Unknown fixture weather');
if(!output||!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use LOOPBACK_URL FIXTURE_INPUT OUTPUT.');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const weather of requestedWeathers.length?requestedWeathers:allowed){
  const dir=path.join(output,weather);
  await mkdir(dir,{recursive:true});
  const reference=JSON.parse(await readFile(path.join(input,weather,'fixture-signature.json'),'utf8'));
  const page=await browser.newPage({viewport:{width:320,height:180},deviceScaleFactor:1});
  if(timeGPU)await page.addInitScript(installGPUTimestamps);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const outputs=new Set(['beauty-traa','albedo','normals','roughness','direct','indirect','reflections','coverage']);
  await page.exposeFunction('writeLinearImage',(name,str)=>{
   if(!outputs.has(name))throw Error('Unknown linear readback name');
   return writeFile(path.join(dir,name+'.f32'),Buffer.from(str,'base64'));
  });
  const u=new URL(base);u.search=new URLSearchParams({labCapture:'1',labView:process.env.BIOTA_LAB_VIEW??'overview',labVehicle:process.env.BIOTA_LAB_VEHICLE??'original',transportFixture:'1',quality:'high',hideUI:'1',freeze:'1',time:'42',preset:'V2',weather});
  await page.goto(u.href);
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:150000});
  const scripts=await page.locator('script[src]').evaluateAll(nodes=>nodes.map(n=>n.src));const bundles=[];
  for(const url of scripts){const data=await (await page.request.get(url)).body();bundles.push({url:new URL(url).pathname,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});}
  const detail=await page.evaluate(async({weather,sha,referenceCamera,referenceProjection,captureProperties,timeGPU})=>{
   const api=window.__BIOTA_TRANSPORT__;if(!api)throw Error('Fixture unavailable');
   api.stopLoop();
   if(api.atmosphere.state.weather!==weather)throw Error('Unexpected initialized fixture weather');
   window.__BIOTA__.setTime(42);
   await window.__BIOTA_FIXTURE_TOOLS__.selectLabVehicle?.(api.scene,api.renderer,new URLSearchParams(location.search).get('labVehicle'),api.trafficReflections);
   const {group,sourceRoots}=window.__BIOTA_FIXTURE_TOOLS__.buildTransportFixture(api.scene,api.camera,weather,{authoredTangents:true});
   const camera=api.camera.matrixWorld.toArray(),projection=api.camera.projectionMatrix.toArray();
   if(![camera,projection].every((values,k)=>values.every((v,index)=>v===[referenceCamera,referenceProjection][k][index])))throw Error('Fixture camera or unjittered projection changed');
   const buffers=[];
   for(const mesh of group.children)for(const key of ['position','normal','uv','color','bend','tangent']){
    const a=mesh.geometry.attributes[key];if(a)buffers.push(a.array.buffer);
   }
   const digest=await crypto.subtle.digest('SHA-256',await new Blob(buffers).arrayBuffer());
   const actual=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
   if(actual!==sha)throw Error('Changed primary geometry '+actual);
   for(const root of sourceRoots)root.visible=false;
   api.scene.add(group);api.trafficReflections?.setDonorSubset(group);api.field.bind(group);
   api.scene.fog=null;api.scene.fogNode=null;api.pipeline.resetHistory();
   for(let frame=0;frame<64;frame++){
    if(timeGPU&&frame===40)window.__worldTimes.arm();
    await new Promise(requestAnimationFrame);
    api.pipeline.render();
   }
   const gpu=timeGPU?await window.__worldTimes.collect(24):null;
   // r181.2 writes scene-linear RGBA16F here before bloom and exposure.
   const target=api.pipeline.temporal._resolveRenderTarget;
   if(target.width!==320||target.height!==180||target.texture.name!=='TRAANode.resolve')throw Error('Unexpected r181 temporal resolve target');
   const half=await api.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
   if(half.length!==320*180*4)throw Error('Unexpected readback size');
   const data=new Float32Array(new Float16Array(half.buffer,half.byteOffset,half.length));
   if(!data.every(Number.isFinite))throw Error('Nonfinite temporal readback');
   async function save(name,values) {
    const reader=new FileReader();
    const encoded=new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;});
    reader.readAsDataURL(new Blob([values.buffer]));await window.writeLinearImage(name,await encoded);
   }
   await save('beauty-traa',data);
   if(captureProperties){
    await api.captureLinear('beauty-linear');
    for(const name of ['albedo','normals','roughness','direct','indirect','reflections','coverage']){
     const layer=await api.captureLinear(name);
     if(layer.width!==320||layer.height!==180||layer.data.length!==320*180*4||!layer.data.every(Number.isFinite))throw Error('Invalid settled property '+name);
     await save(name,layer.data);
    }
   }
   return {geometrySHA256:actual,camera,projection,gpu,framesSettled:64,protocol:'fresh browser page; no property or composite reads before or during temporal resolve',width:320,height:180,field:'scene-linear RGB, production TRAA before bloom and exposure'};
  },{weather,sha:reference.geometrySHA256,referenceCamera:reference.camera,referenceProjection:reference.projection,captureProperties,timeGPU});
  if(errors.length)throw Error(errors.join('\n').slice(0,600));
  await writeFile(path.join(dir,'source-bundle.json'),JSON.stringify(bundles,null,2));
  await writeFile(path.join(dir,'temporal.json'),JSON.stringify(detail,null,2));console.log(weather,detail.geometrySHA256);
  await page.close();
 }
}finally{await browser.close();}
