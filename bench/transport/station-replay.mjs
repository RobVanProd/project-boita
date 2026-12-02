/** Replay real production camera and world states, independent of wall time or encoding. */
import {chromium} from 'playwright';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path';
import {installGPUTimestamps} from './world-timestamps.mjs';

const [base, output, weather='wet', mode='capture']=process.argv.slice(2);
const recipeBytes=await readFile(new URL('./station-replay.json',import.meta.url));
const recipe=JSON.parse(recipeBytes);
if(!base || !output || !recipe.weather.includes(weather) || !['capture','profile','pace'].includes(mode)) throw Error('Usage: node bench/transport/station-replay.mjs LOOPBACK_URL OUTPUT_DIR noon|overcast|wet capture|profile|pace');
const url=new URL(base);
if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('This runner needs the loopback fixture API.');
for(const [k,v] of Object.entries({transportFixture:'1',time:'42',freeze:'1',preset:'V2',quality:'high',hideUI:'1',weather}))url.searchParams.set(k,v);
await mkdir(output,{recursive:true});
const hash=data=>createHash('sha256').update(data).digest('hex');
const poses=Array.from({length:recipe.frames},(_,i)=>{
 const t=Math.max(0,(i-recipe.stationaryFrames+1)/(recipe.frames-recipe.stationaryFrames));
 const u=t*t*(3-2*t);
 const lerp=(a,b)=>a.map((v,k)=>v+(b[k]-v)*u);
 return {t:recipe.startTime+i/recipe.fps,eye:lerp(recipe.eyeStart,recipe.eyeEnd),target:lerp(recipe.targetStart,recipe.targetEnd)};
});
const browser=await chromium.launch({channel:'chrome',headless:true});
let encoder,done;
try{
 const page=await browser.newPage({viewport:{width:recipe.width,height:recipe.height},deviceScaleFactor:1});
 const errors=[],assets=new Set();
 page.on('response',res=>{
  const file=new URL(res.url()).pathname;
  if(file.includes('/assets/vehicles/city-sample/')&&res.ok())assets.add(file);
 });
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_'))errors.push(m.text())});
 if(mode==='profile')await page.addInitScript(installGPUTimestamps);
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden===false,null,{timeout:240000});
 const script=await page.locator('script[src]').first().getAttribute('src');
 const bundle=hash(await (await page.request.get(new URL(script,url.href).href)).body());
 const settings=await page.evaluate(({poses,recipe,mode})=>{
  const a=window.__BIOTA__, s=window.__BIOTA_TRANSPORT__;
  if(!s||!a.ready)throw Error('Native transport API unavailable');
  const d=a.getDiagnostics(false);
  if(d.backend!=='webgpu'||/swiftshader|llvmpipe|warp/i.test(JSON.stringify(d.adapter))||s.renderer.domElement.width!==recipe.width)throw Error('Expected native WebGPU at recipe resolution');
  s.stopLoop();
  const camera=s.camera, pipeline=s.pipeline, origReset=pipeline.resetHistory;
  camera.fov=recipe.fov;camera.near=recipe.near;camera.far=recipe.far;camera.updateProjectionMatrix();pipeline.resetHistory();
  // setTime also handles interactive seeks. A consecutive fixed step preserves the live temporal history.
  let sample=0;
  const gi=pipeline.screenLight, nativeGi=gi?.updateBefore;
  if(gi)gi.updateBefore=function(frame){const f=Object.create(frame);f.frameId=sample;return nativeGi.call(this,f)};
  if(!pipeline.temporal)throw Error('Missing high quality TRAA');
  pipeline.temporal._jitterIndex=0;
  let costs={};
  if(mode==='profile'){
   function stage(object, method, label){
    if(!object || typeof object[method]!=='function')return;
    const native=object[method];
    object[method]=function(...args){
     const outer=window.__biotaPassName, begin=performance.now();
     window.__biotaPassName=label;
     try{return native.apply(this,args)}finally{
      const elapsed=performance.now()-begin;costs[label]=(costs[label]??0)+elapsed;
      if(outer)costs[outer]=(costs[outer]??0)-elapsed;
      window.__biotaPassName=outer;
     }
    };
   }
   stage(s.trafficReflections,'prepare','road reflections');
   stage(pipeline.scenePass,'updateBefore','scene MRT');stage(pipeline.screenLight,'updateBefore','SSGI');
   stage(pipeline.litTarget,'updateBefore','GI composition');stage(pipeline.donorTarget,'updateBefore','GI input');
   stage(pipeline.temporal,'updateBefore','temporal resolve');
   const bloom=pipeline.disposables.find(n=>n.constructor.name==='BloomNode'||n.isBloomNode);
   stage(bloom,'updateBefore','bloom');
   s.atmosphere.csm._shadowNodes.forEach((node,i)=>stage(node,'updateBefore','shadow cascade '+i));
   stage(pipeline,'render','presentation and other');
  }
  const truck=s.scene.getObjectByName('Coastal traffic and parked vehicles');
  const witnesses=truck.children.filter(o=>o.userData.cityVehicleId||o.name==='coastal-work-pickup');
  function frame(i){
   costs={};const p=poses[i],start=performance.now();
   camera.position.fromArray(p.eye);camera.lookAt(...p.target);camera.updateMatrixWorld(true);
   pipeline.resetHistory=()=>{};try{a.setTime(p.t)}finally{pipeline.resetHistory=origReset}
   const updated=performance.now();pipeline.render();const submitted=performance.now();
   const positions=witnesses.map(o=>[o.position.toArray(),o.quaternion.toArray()]);
   const detail=s.fleetDetail();
   sample++;
   return {camera:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray(),positions,detail,t:s.atmosphere.state.time,cpuUpdateMs:updated-start,cpuSubmitMs:submitted-updated,stageCpu:costs};
  }
  window.__stationStep=frame;
  return {weather:s.atmosphere.state.weather,sun:s.atmosphere.state.sunDirection.toArray(),sky:s.atmosphere.skyAsset,wind:s.atmosphere.state.wind,wetness:s.atmosphere.state.wetness,exposure:s.renderer.toneMappingExposure,toneMapping:s.renderer.toneMapping,outputColorSpace:s.renderer.outputColorSpace,seed:d.seed,adapter:d.adapter,commit:d.commit,backend:d.backend,vehicles:witnesses.length,width:s.renderer.domElement.width,height:s.renderer.domElement.height};
 },{poses,recipe,mode});
 await page.evaluate(async()=>{for(let i=0;i<64;i++){await new Promise(requestAnimationFrame);window.__stationStep(0)}});
 const states=[],timings=[];
 if(mode==='capture'){
  encoder=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(recipe.fps),'-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',path.join(output,'replay.mp4')],{stdio:['pipe','ignore','inherit']});
  done=once(encoder,'close');
  for(let i=0;i<poses.length;i++){
   const r=await page.evaluate(async({i,key})=>{await new Promise(requestAnimationFrame);const state=window.__stationStep(i),canvas=window.__BIOTA_TRANSPORT__.renderer.domElement;return {state,jpg:canvas.toDataURL('image/jpeg',.97).split(',')[1],png:key?canvas.toDataURL('image/png').split(',')[1]:null}},{i,key:[0,44,83,119].includes(i)});
   states.push(r.state);if(!encoder.stdin.write(Buffer.from(r.jpg,'base64')))await once(encoder.stdin,'drain');
   if(r.png)await writeFile(path.join(output,'frame-'+i+'.png'),Buffer.from(r.png,'base64'));
  }
  encoder.stdin.end();if((await done)[0]!==0)throw Error('Video encoder failed');
 }else if(mode==='pace'){
  const rows=await page.evaluate(async n=>{
   const rows=[];
   for(let run=0;run<3;run++){
    if(run===1) {
     // Traverse the full route outside the timing sample, including its final view.
     for(let i=0;i<n;i++){await new Promise(requestAnimationFrame);window.__stationStep(i)}
    }
    window.__BIOTA_TRANSPORT__.pipeline.resetHistory();
    for(let i=0;i<16;i++){await new Promise(requestAnimationFrame);window.__stationStep(0)}
    let last;
    for(let i=0;i<n;i++){
     const now=await new Promise(requestAnimationFrame), state=window.__stationStep(i);
     rows.push({...state,run,warmup:run===0?'opening-pose':'complete-route',frame:i,intervalMs:last===undefined?null:now-last});last=now;
    }
   }
   return rows;
  },poses.length);
  states.push(...rows);
 }else{
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');
  for(let start=0;start<poses.length;start+=12){
   const n=Math.min(12,poses.length-start);
   const r=await page.evaluate(async({start,n})=>{const rows=[];window.__worldTimes.arm();for(let i=0;i<n;i++){await new Promise(requestAnimationFrame);rows.push(window.__stationStep(start+i))}return {rows,gpu:await window.__worldTimes.collect(n)}},{start,n});
   states.push(...r.rows);timings.push(r.gpu);
  }
  const {profile}=await cdp.send('Profiler.stop');await writeFile(path.join(output,'cpu.cpuprofile'),JSON.stringify(profile));
 }
 if(errors.length)throw Error(errors.join('\n'));
 const signatures=states.map(({camera,projection,positions,t})=>hash(JSON.stringify({camera,projection,positions,t})));
 const detailSignatures=states.map(s=>hash(JSON.stringify(s.detail)));
 const fleetFiles=[...assets].sort();
 if(fleetFiles.some(file=>file.endsWith('/city-04-close.glb')) && !states.some(s=>s.detail.some(car=>car.panels.some(p=>p.variant==='close'))))
   throw Error('Loaded original pickup panels never appeared on this route');
 await writeFile(path.join(output,mode+'.json'),JSON.stringify({settings,recipeSHA256:hash(recipeBytes),bundle,fleetFiles,states,signatures,detailSignatures,timings},null,2));
 console.log(weather,mode,states.length,settings,hash(JSON.stringify(signatures)));
}finally{if(encoder&&!encoder.stdin.writableEnded)encoder.kill();await browser.close()}
