import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

const [host,out,...conditions]=process.argv.slice(2);
if(!out||!['localhost','127.0.0.1'].includes(new URL(host).hostname))throw Error('Use the local native preview URL and an output directory');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const weather of conditions.length?conditions:['noon','sunset','overcast','wet']){
  const dir=path.join(out,weather);await mkdir(dir,{recursive:true});
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const url=new URL('/lab-oak-optics/',host);
  url.search=new URLSearchParams({weather,oak:'scans-backlit',labView:'overview'});
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__BIOTA_LAB__?.ready||document.body.textContent.includes('Roadside lab failed:')||!document.querySelector('#unsupported')?.hidden,null,{timeout:160000});
  const start=await page.evaluate(async()=>{
   const api=window.__BIOTA_TRANSPORT__;if(!window.__BIOTA_LAB__?.ready)throw Error(document.body.innerText.slice(-500));
   const canvas=api.renderer.domElement;
   if(canvas.width!==1920||canvas.height!==1080||window.__BIOTA_LAB__.context!=='street'||api.atmosphere.state.time!==42)throw Error('Unmatched station.');
   const selected={};api.scene.traverse(o=>{if(o.isInstancedMesh&&o.count===1&&Math.abs(o.instanceMatrix.array[14]+26.2)<.001){
    if(o.name==='Coastal live oak: leaves')selected.leaves=o;
    if(o.name==='Coastal live oak: wood')selected.wood=o;
   }});
   const {leaves,wood}=selected;if(!leaves||!wood||!leaves.visible)throw Error('Expected station oak');
   const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
   const buffers=[];for(const mesh of [leaves,wood])for(const a of [mesh.geometry.index,...Object.values(mesh.geometry.attributes)])if(a)buffers.push(a.array.buffer);
   const geometrySHA256=await digest(await new Blob(buffers).arrayBuffer());
   const captureSignature=()=>{
    const others=[];api.scene.traverse(o=>{if(o.isMesh&&o!==leaves)others.push([o.uuid,o.geometry.uuid,...(Array.isArray(o.material)?o.material:[o.material]).map(m=>m.uuid)]);});
    const m=leaves.material;
    return {geometry:leaves.geometry.uuid,wood:wood.geometry.uuid,others:JSON.stringify(others),maps:[m.map.uuid,m.roughnessMap.uuid,m.normalMap.uuid],surface:[m.color.getHex(),m.roughness,m.normalScale.x,m.normalScale.y,m.leafThicknessMetres,m.alphaTest],material:m.uuid,hooks:m.customProgramCacheKey().split(':lab-leaf-backside').length-1};
   };
   window.__paired={leaves,captureSignature,digest,initial:captureSignature()};
   return {geometrySHA256,blades:window.__OAK_STUDY__.blades,leafTriangles:leaves.geometry.index.count/3,woodTriangles:wood.geometry.index.count/3,dimensions:[canvas.width,canvas.height],weather:api.atmosphere.state.weather,time:api.atmosphere.state.time,exposure:api.renderer.toneMappingExposure,backend:window.__BIOTA__.getDiagnostics().backend};
  });
  if(start.weather!==weather)throw Error('Weather did not match requested case.');
  const script=await page.locator('script[src]').first().getAttribute('src');
  start.bundleSHA256=createHash('sha256').update(await (await page.request.get(new URL(script,url).href)).body()).digest('hex');
  const reports={};
  for(const view of ['overview','canopy']){
   await page.getByLabel('Camera',{exact:true}).selectOption(view);
   for(const mode of ['scans','scans-backlit']){
    await page.getByLabel('Oak foliage',{exact:true}).selectOption(mode);
    await page.waitForFunction(mode=>new URL(location.href).searchParams.get('oak')===mode,mode);
    await page.evaluate(async mode=>{
     const s=window.__paired;
     const before=s.captureSignature();await window.__OAK_SET__(mode);const actual=s.captureSignature(),base=s.initial;
     if(JSON.stringify(before)!==JSON.stringify(actual))throw Error('Reinstalling an optic changed resources.');
     if(actual.hooks!==(mode==='scans'?0:1)||((mode==='scans')===(actual.material===base.material)))throw Error('Incorrect isolated shader.');
     for(const prop of ['geometry','wood','others','maps','surface'])if(JSON.stringify(actual[prop])!==JSON.stringify(base[prop]))throw Error('Unexpected change: '+prop);
     for(let i=0;i<64;i++)await new Promise(requestAnimationFrame);
    },mode);
    await page.screenshot({path:path.join(dir,view+'-'+mode+'.png'),style:'nav[aria-label="Roadside laboratory"] {visibility:hidden!important}'});
   }
   reports[view]=await page.evaluate(async()=>{
    const api=window.__BIOTA_TRANSPORT__,s=window.__paired;
    // Hold the screen loop during AOV reads so every material sees the same
    // unjittered camera and the inspector runs without another renderer pass.
    const nativeRender=api.pipeline.render;api.pipeline.render=()=>{};
    let absent,base,lit;
    try{
     const capture=async mode=>{
      await window.__OAK_SET__(mode);
      await api.captureLinear('beauty-opaque');
      return {radiance:(await api.captureLinear('beauty-opaque')).data,albedo:(await api.captureLinear('albedo')).data};
     };
     base=await capture('scans');lit=await capture('scans-backlit');
     s.leaves.visible=false;absent=(await api.captureLinear('albedo')).data;
    }finally{s.leaves.visible=true;api.pipeline.render=nativeRender;api.pipeline.resetHistory();}
    const mask=new Uint8Array(1920*1080);let count=0,baseY=0,litY=0,otherY=0,albedoChanged=0,leafAlbedoChanged=0,albedoMax=0;
    const luma=(d,j)=>.2126*d[j]+.7152*d[j+1]+.0722*d[j+2];
    for(let i=0;i<mask.length;i++){
     const j=i*4;
     const ad=Math.max(...[0,1,2,3].map(k=>Math.abs(base.albedo[j+k]-lit.albedo[j+k])));if(ad){albedoChanged++;albedoMax=Math.max(albedoMax,ad);}
     const a=luma(base.radiance,j),b=luma(lit.radiance,j);
     if(!Number.isFinite(a+b))throw Error('Invalid radiance');
     if([0,1,2].some(k=>lit.albedo[j+k]!==absent[j+k])){mask[i]=1;count++;if(ad)leafAlbedoChanged++;baseY+=a;litY+=b;}
     else otherY+=Math.abs(a-b);
    }
    if(!count||litY<=baseY)throw Error('Missing visible transmitted light on selected oak '+[count,baseY,litY]);
    if(leafAlbedoChanged>count*.001)throw Error('Unexpected calibrated leaf pixel differences '+JSON.stringify({count,albedoChanged,leafAlbedoChanged,albedoMax}));
    return {albedoChanged,leafAlbedoChanged,albedoMax,pixels:count,scans:baseY/count,backlit:litY/count,relativeGain:litY/baseY-1,otherMeanAbsoluteDelta:otherY/(mask.length-count),maskSHA256:await s.digest(mask.buffer),albedoSHA256:await s.digest(base.albedo.buffer),camera:api.camera.matrixWorld.toArray(),fov:api.camera.fov};
   });
   console.log(weather,view,reports[view].pixels,reports[view].relativeGain);
  }
  if(errors.length)throw Error(errors.join('\n').slice(0,1500));
  await writeFile(path.join(dir,'capture.json'),JSON.stringify({...start,views:reports},null,2));
  await page.close();
 }
}finally{await browser.close();}
