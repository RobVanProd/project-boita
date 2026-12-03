/** Capture registered cameras and real-time motion through the release's ordinary pipeline. */
import { captureLaunchTurn, launchRegistration } from './launch-turn.mjs';
import { traceHoldoutStartup } from './holdout-startup-trace.mjs';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';

const [base, destination, expectedBundle] = process.argv.slice(2);
const url = new URL(base);
if (!['127.0.0.1','localhost'].includes(url.hostname) || !destination || !/^[a-f0-9]{64}$/.test(expectedBundle ?? '')) {
  throw Error('Supply a loopback URL, output directory and full production JS SHA-256');
}
const dir = path.resolve(destination);
await mkdir(dir,{recursive:true});
const recipeText = await readFile(new URL('./holdout-poses.json',import.meta.url),'utf8');
const hash = data => createHash('sha256').update(data).digest('hex');
const config = JSON.parse(recipeText.replace(/^\uFEFF/,''));
// Additional diagnostic cameras keep the owner's frozen holdouts and their
// receipt intact. A different camera list gets a distinct reproducible hash.
const extension=process.env.BIOTA_ADDITIONAL_POSES;
let recipeHash=hash(recipeText);
if(extension){
  const extraText=await readFile(extension,'utf8');
  const extra=JSON.parse(extraText.replace(/^\uFEFF/,''));
  const ids=new Set(config.poses.map(p=>p.id));
  for(const pose of extra){
    if(!pose.id || ids.has(pose.id) || ![pose.eye,pose.target].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)) ||
      !['noon','sunset','overcast','wet','dusk','night'].includes(pose.weather) ||
      !(pose.fov>0 && pose.fov<179 && pose.near>0 && pose.far>pose.near))throw Error('Invalid additional holdout camera '+pose.id);
    ids.add(pose.id);
  }
  config.poses.push(...extra);
  recipeHash=hash(JSON.stringify([hash(recipeText),hash(extraText)]));
}
const startupWeather=process.env.BIOTA_HOLDOUT_START_WEATHER ?? 'wet';
if (!['noon','sunset','overcast','wet','dusk','night'].includes(startupWeather)) throw Error('Invalid holdout startup weather');
if (process.env.BIOTA_HOLDOUT_START_WEATHER) recipeHash=hash(JSON.stringify([recipeHash,startupWeather]));
const selected=process.argv.slice(5);
const standard=selected.filter(n=>/^still-V[0-7]-(noon|sunset|overcast|wet|dusk|night)$/.test(n))
  .map(n=>{const [,preset,weather]=n.split('-');return {preset,weather};});
if(selected.length){
  const motionId = p => p.preset+'-'+p.weather;
  const names=[...config.poses.map(p=>p.id),...config.motionWindows.map(motionId),...standard.map(p=>'still-'+motionId(p)), 'stern-turn'];
  if(selected.some(id=>!names.includes(id)))throw Error('Unknown registered view');
  config.poses=config.poses.filter(p=>selected.includes(p.id));
  config.motionWindows=config.motionWindows.filter(p=>selected.includes(motionId(p)));
}
const browser = await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});
try {
  const page = await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  if(process.env.BIOTA_HOLDOUT_STARTUP_TRACE==='1')await traceHoldoutStartup(page,path.join(dir,'startup.ndjson'));
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if (e.type()==='error' && !e.text().includes('favicon.ico')) errors.push(e.text());});
  page.on('response',r=>{if (r.status()>=400 && !r.url().endsWith('favicon.ico')) errors.push(r.status()+' '+r.url());});
  url.search = new URLSearchParams({transportFixture:'1',preset:'V2',quality:config.profile,weather:startupWeather,time:String(config.seconds),freeze:'1',hideUI:'1'});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
  if(!await page.evaluate(()=>window.__BIOTA__?.ready)){
    throw Error('Production initialization failed '+JSON.stringify({message:await page.locator('#unsupported-message').innerText(),errors}));
  }
  const src = await page.locator('script[src]').first().getAttribute('src');
  const bundle = hash(await (await page.request.get(new URL(src,url).href)).body());
  if (bundle!==expectedBundle) throw Error('Unexpected production bundle '+bundle);
  await page.locator('#show-ui').evaluate(e=>e.style.visibility='hidden');
  const receipt = {bundle,selected,recipe:recipeHash,url:url.href,poses:{},motion:{},standard:{}};
  const frames = n=>page.evaluate(async count=>{for(let i=0;i<count;i++)await new Promise(requestAnimationFrame)},n);
  async function setWeather(weather) {
    await page.evaluate(async w=>{
      const api=window.__BIOTA_TRANSPORT__,app=window.__BIOTA__;
      if(!api || !app.ready)throw Error('Release camera API unavailable');
      await api.setWeather(w);app.freeze(true);app.setTime(42);
    },weather);
    await frames(3);
  }
  for(const weather of new Set([...config.poses,...config.motionWindows,...standard].map(p=>p.weather))) {
    await setWeather(weather);
    for(const p of standard.filter(p=>p.weather===weather)){
      await page.evaluate(p=>{window.__BIOTA__.setPreset(p);window.__BIOTA__.setTime(42);},p.preset);
      await frames(64);
      const d=await page.evaluate(()=>window.__BIOTA__.getDiagnostics(false));
      if(d.backend!=='webgpu' || d.adapter.architecture!=='rdna-3' || d.errors.length || d.assetErrors.length ||
        d.geometryErrors.length || d.quality!==config.profile || d.time!==42 || d.weather!==weather || d.preset!==p.preset ||
        !d.assets.some(a=>a.id==='city-sample-city-04' && a.count>0) ||
        [d.internalResolution,d.outputResolution].some(r=>r.width!==1920 || r.height!==1080))throw Error('Invalid standard capture');
      const id=p.preset+'-'+p.weather,name=id+'.png';
      const bytes=await page.screenshot({path:path.join(dir,name)});
      receipt.standard[id]={sha256:hash(bytes),settleFrames:64,diagnostics:d};
      if(selected.includes('stern-turn') && p.preset==='V4') receipt.standard[id].launch=await page.evaluate(launchRegistration);
      await writeFile(path.join(dir,'holdouts.json'),JSON.stringify(receipt,null,2)+'\n');
      console.log('Captured',id);
    }
    for (const pose of config.poses.filter(p=>p.weather===weather)) {
      await page.evaluate(p=>window.__BIOTA__.setPreset(p.anchor??'V2'),pose);
      await frames(4);
      const imageState=await page.evaluate(p=>{
        const app=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__,{camera,controls}=t;
        let eye=camera.position.clone(),target=controls.target.clone();
        if(p.anchor) {
          const hero=t.scene.getObjectByName('CarConcept-unbranded-licensed-hero');
          if(!hero)throw Error('Missing production hero transform');
          const rotation=hero.getWorldQuaternion(camera.quaternion.clone());
          eye.add(eye.clone().fromArray(p.eyeCameraOffset).applyQuaternion(rotation));
          target.add(target.clone().fromArray(p.targetCameraOffset).applyQuaternion(rotation));
        }else{eye.fromArray(p.eye);target.fromArray(p.target);}
        app.setPreset('V2');
        // Free only the inspection camera's orbit limits while registering this eye and aim.
        // Production orbit controls clamp upward inspection angles during update().
        controls.minPolarAngle=0;controls.maxPolarAngle=Math.PI;
        controls.minDistance=0;controls.maxDistance=Infinity;
        camera.position.copy(eye);controls.target.copy(target);camera.lookAt(target);
        camera.fov=p.fov;camera.near=p.near;camera.far=p.far;camera.updateProjectionMatrix();controls.update();
        t.pipeline.resetHistory();return {eye:eye.toArray(),target:target.toArray()};
      },pose);
      await frames(config.settleFrames);
      const state=await page.evaluate(()=>{
        const t=window.__BIOTA_TRANSPORT__,d=window.__BIOTA__.getDiagnostics(false);
        return {camera:t.camera.matrixWorld.toArray(),projection:t.camera.projectionMatrix.toArray(),
          eye:t.camera.position.toArray(),target:t.controls.target.toArray(),sky:t.atmosphere.skyAsset.id,
          exposure:t.renderer.toneMappingExposure,toneMapping:t.renderer.toneMapping,outputSpace:t.renderer.outputColorSpace,
          sun:t.atmosphere.state.sunDirection.toArray(),wind:t.atmosphere.state.wind,wetness:t.atmosphere.state.wetness,diagnostics:d};
      });
      const d=state.diagnostics;
      if(d.backend!=='webgpu'||d.adapter.vendor!=='amd'||d.adapter.architecture!=='rdna-3'||d.time!==42||
         d.seed!==config.seed||d.quality!==config.profile||d.weather!==pose.weather||d.errors.length||d.geometryErrors.length||d.assetErrors.length||
         !d.assets.some(a=>a.id==='city-sample-city-04'&&a.count>0)||[d.internalResolution,d.outputResolution].some(r=>r.width!==1920||r.height!==1080)||
         state.eye.some((x,i)=>Math.abs(x-imageState.eye[i])>1e-6))
        throw Error('Bad holdout diagnostics for '+pose.id+' '+JSON.stringify({d,eye:state.eye,wanted:imageState.eye}));
      const png=await page.screenshot({path:path.join(dir,pose.id+'.png')});
      receipt.poses[pose.id]={...state,sha256:hash(png)};
      await writeFile(path.join(dir,'holdouts.json'),JSON.stringify(receipt,null,2)+'\n');
      console.log('Captured',pose.id);
    }
    for(const m of config.motionWindows.filter(p=>p.weather===weather)) {
      await page.evaluate(p=>{window.__BIOTA__.setPreset(p);window.__BIOTA__.setTime(42)},m.preset);
      await frames(32);
      const motion=await page.evaluate(async spec=>{
        const canvas=document.querySelector('#world'), app=window.__BIOTA__;
        const stream=canvas.captureStream(60), mimeType='video/webm;codecs=vp9',chunks=[];
        const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:14000000});
        recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
        const done=new Promise(resolve=>{recorder.onstop=resolve});
        const times=[], start=performance.now();recorder.start();app.freeze(false);
        do{times.push(await new Promise(requestAnimationFrame));}while(times.at(-1)-start < spec.durationSeconds*1000);
        const end=app.getDiagnostics(false);app.freeze(true);recorder.stop();await done;stream.getTracks().forEach(t=>t.stop());
        const blob=new Blob(chunks,{type:mimeType});
        const data=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob)});
        return {data,times,mimeType,start,durationMs:times.at(-1)-start,simulationEnd:end.time,output:end.outputResolution,hardware:end.adapter};
      },m);
      const {data,...witness}=motion,key=m.preset+'-'+weather, bytes=Buffer.from(data,'base64');
      await writeFile(path.join(dir,key+'.webm'),bytes);receipt.motion[key]={...witness,sha256:hash(bytes)};
      await writeFile(path.join(dir,'holdouts.json'),JSON.stringify(receipt,null,2)+'\n');
      console.log('Recorded',key);
    }
  }
  if(selected.includes('stern-turn')){
    await setWeather('noon');
    const {data,...witness}=await page.evaluate(captureLaunchTurn);
    const bytes=Buffer.from(data,'base64');
    await writeFile(path.join(dir,'stern-turn.webm'),bytes);
    receipt.motion['stern-turn']={...witness,sha256:hash(bytes)};
    await writeFile(path.join(dir,'holdouts.json'),JSON.stringify(receipt,null,2)+'\n');
    console.log('Recorded stern turn');
  }
  if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();}
