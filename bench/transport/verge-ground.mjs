import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {installGPUTimestamps} from './world-timestamps.mjs';

const [base,out,...arguments_]=process.argv.slice(2);
const weathers=arguments_.filter(argument=>!argument.startsWith('--'));
if(!out||!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Expected a local street URL and output directory');
const cameras=arguments_.includes('--surroundings')?{
  standing:{eye:[-31.20,4.42,-30.8],target:[-27.7,2.87,-21.4],fov:46},
  elevated:{eye:[-34.2,9.55,-36.3],target:[-27.3,2.63,-20.0],fov:48},
}:{
  standing:{eye:[-30.65,4.414,-18.3],target:[-29.35,3.10,-24.9],fov:47},
  close:{eye:[-30.18,3.415,-21.77],target:[-29.08,2.79,-22.85],fov:43},
};
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const weather of weathers.length?weathers:['noon','overcast']){
  const dir=path.join(out,weather);await mkdir(dir,{recursive:true});
  const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1}),page=await ctx.newPage(),errors=[];
  await page.addInitScript(installGPUTimestamps);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||(m.type()==='warning'&&/THREE.TSL|shader module|pipeline validation/i.test(m.text())))errors.push(m.text());});
  const url=new URL(base);url.search=new URLSearchParams({preset:'V2',quality:'high',transportFixture:'1',time:'42',freeze:'1',hideUI:'1',weather});
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:160000});
  if(!await page.evaluate(()=>window.__BIOTA__.ready)){
   const diagnostics=await page.evaluate(()=>window.__BIOTA__.getDiagnostics(false));
   await writeFile(path.join(dir,'startup-failure.json'),JSON.stringify({errors,diagnostics},null,2));
   throw Error('V2 startup failed: '+errors.join('\n').slice(0,3000));
  }
  const bundle=await page.locator('script[type=module][src]').first().getAttribute('src');
  const bytes=await (await page.request.get(new URL(bundle,base).href)).body();
  const frames=n=>page.evaluate(n=>new Promise(done=>{function next(){if(--n)requestAnimationFrame(next);else done();}requestAnimationFrame(next);}),n);
  const records={};
  for(const [view,pose] of Object.entries(cameras)){
   const projection=await page.evaluate(({pose,weather})=>{
    const api=window.__BIOTA_TRANSPORT__,d=window.__BIOTA__.getDiagnostics(false);
    if(!window.__BIOTA__.ready||d.backend!=='webgpu'||d.weather!==weather||!d.frozen||d.time!==42)throw Error('Unexpected capture state '+JSON.stringify(d.errors));
    if(!window.__vergeCameraPrepared){api.stopLoop();window.__vergeCameraPrepared=true;api.renderer.setAnimationLoop(()=>api.pipeline.render());}
    api.camera.position.fromArray(pose.eye);api.camera.lookAt(...pose.target);api.camera.fov=pose.fov;api.camera.updateProjectionMatrix();api.camera.updateMatrixWorld(true);api.pipeline.resetHistory();
    return {world:api.camera.matrixWorld.toArray(),projection:api.camera.projectionMatrix.toArray(),adapter:d.adapter};
   },{pose,weather});
   await frames(64);
   await page.screenshot({path:path.join(dir,view+'.png'),style:'#show-ui {visibility:hidden!important}'});
   const detail = await page.evaluate(() => {
     const api = window.__BIOTA_TRANSPORT__;
     const rooted = api.scene.getObjectByName('Rooted roadside turf');
     const margin = [];
     for (const mesh of api.scene.getObjectsByProperty('isInstancedMesh', true)) {
       const cells = mesh.userData.groundSourceCells ?? [{name: mesh.name, count: mesh.instanceMatrix.count}];
       for (const cell of cells) {
         if (cell.name.startsWith('Station margin grass')) {
           margin.push({strip: cell.name, instances: cell.count, trianglesPerRunner: mesh.geometry.index.count / 3});
         }
       }
     }
     return {calls: api.renderer.info.render.drawCalls, triangles: api.renderer.info.render.triangles,
       ground: rooted?.geometry.userData ?? null, margin};
   });
   const blocks=[];
   for(let i=0;i<3;i++){await page.evaluate(()=>window.__worldTimes.arm());await frames(30);blocks.push(await page.evaluate(()=>window.__worldTimes.collect(12)));}
   records[view]={pose,...projection,...detail,blocks};
   if(errors.length)throw Error(errors.join('\n'));
  }
  await writeFile(path.join(dir,'capture.json'),JSON.stringify({weather,time:42,dimensions:[1280,720],bundle,sha256:createHash('sha256').update(bytes).digest('hex'),records,errors},null,2));
  console.log(weather,bundle,Object.keys(records));await ctx.close();
 }
 if(arguments_.includes('--startup-v7')){
  const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1}),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||(m.type()==='warning'&&/THREE.TSL|shader module|pipeline validation/i.test(m.text())))errors.push(m.text());});
  const url=new URL(base);url.search=new URLSearchParams({preset:'V7',quality:'high',transportFixture:'1',time:'42',freeze:'1',hideUI:'1',weather:'noon'});
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:160000});
  const state=await page.evaluate(()=>{
    const d=window.__BIOTA__.getDiagnostics(false),mesh=window.__BIOTA_TRANSPORT__.scene.getObjectByName('Rooted roadside turf');
    return {ready:window.__BIOTA__.ready,backend:d.backend,preset:d.preset,asset:mesh?.userData.assetId,instances:mesh?.count,geometry:mesh?.geometry.userData,errors:d.errors};
  });
  if(errors.length||state.backend!=='webgpu'||state.instances!==1||!state.geometry?.runners||state.errors?.length)throw Error(JSON.stringify({state,errors}));
  await writeFile(path.join(out,'v7-startup.json'),JSON.stringify({state,errors},null,2));
  console.log('V7',state);await ctx.close();
 }
}finally{await browser.close();}
