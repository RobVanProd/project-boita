/** Sample registered skin on the unchanged, native production renderer. Run only in a GPU slot. */
import { chromium } from 'playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const [base, registration, out, sourceCommit, bundle, subset] = process.argv.slice(2);
if (!base || !['127.0.0.1','localhost'].includes(new URL(base).hostname) ||
    !registration || !out || !/^[a-f0-9]{40}$/.test(sourceCommit ?? '') || !/^[a-f0-9]{64}$/.test(bundle ?? ''))
  throw Error('Supply loopback URL, street-registration.json, output, full production commit and bundle SHA256; optional V5-42-noon, etc.');
const recipe=JSON.parse(await readFile(registration,'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const cases=recipe.views.flatMap(pose=>Object.keys(recipe.weather).map(weather=>({
  label:[pose.id,pose.time,weather].join('-'), pose, weather}))).filter(c=>!subset||subset.split(',').includes(c.label));
if(!cases.length)throw Error('No matching registered case.');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome', headless:true, args:['--enable-unsafe-webgpu','--disable-background-timer-throttling']});
try {
  const page=await browser.newPage({viewport:{width:recipe.width,height:recipe.height},deviceScaleFactor:1});
  page.on('pageerror',e=>console.error(e.message));
  let initialized=false;
  for(const {label,pose,weather} of cases) {
    if(!initialized){
      const url=new URL(base);
      url.search=new URLSearchParams({preset:pose.id,time:String(pose.time),weather,quality:'high',hideUI:'1',freeze:'1',transportFixture:'1'});
      await page.goto(url.href,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__BIOTA__?.ready&&window.__BIOTA_TRANSPORT__,null,{timeout:240000});
      const scripts=await page.locator('script[src]').evaluateAll(es=>es.map(e=>e.src));
      const modules=await Promise.all(scripts.map(async url=>hash(await (await page.request.get(url)).body())));
      if(!modules.includes(bundle))throw Error('Production bundle mismatch for '+label);
      await page.evaluate(()=>{window.__cabinOriginalLoop=window.__BIOTA_TRANSPORT__.renderer.getAnimationLoop();});
      initialized=true;
    } else {
      await page.evaluate(async ({pose,weather})=>{
        const a=window.__BIOTA_TRANSPORT__,app=window.__BIOTA__;
        if(a.atmosphere.state.weather!==weather)await a.setWeather(weather);
        app.setPreset(pose.id);app.setTime(pose.time);
        await a.renderer.setAnimationLoop(window.__cabinOriginalLoop);
      },{pose,weather});
    }
    const id=await page.evaluate(async ({pose,weather,recipe,sourceCommit})=>{
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
      const a=window.__BIOTA_TRANSPORT__, d=window.__BIOTA__.getDiagnostics(false);
      if(d.commit!==sourceCommit||d.sourceDirty||d.backend!=='webgpu'||d.adapter?.architecture!=='rdna-3'||
          d.errors.length||d.assetErrors.length||d.geometryErrors.length||d.quality!=='high'||d.preset!==pose.id||
          d.time!==pose.time||d.weather!==weather||d.outputResolution.width!==recipe.width||
          d.outputResolution.height!==recipe.height||!d.frozen)throw Error('Production state or device mismatch.');
      const delta=(left,right)=>Math.max(...left.map((v,i)=>Math.abs(v-right[i])));
      a.stopLoop();
      a.scene.updateMatrixWorld(true);
      const head=a.scene.getObjectByName('Lee Perry-Smith photographic skin');
      const car=a.scene.getObjectByName('CarConcept-unbranded-licensed-hero');
      if(!head||!car||delta(head.matrixWorld.elements,pose.head)>1e-7||delta(car.matrixWorld.elements,pose.hero)>1e-7||
        delta(a.camera.matrixWorld.elements,pose.camera)>1e-7||delta(a.camera.projectionMatrix.elements,pose.lens)>1e-7)
        throw Error('Camera, lens or vehicle pose differs from CPU registration.');
      if(JSON.stringify(d.fleetDetail)!==JSON.stringify(pose.fleetDetail))throw Error('Active fleet LOD mismatch.');
      const actors=a.scene.getObjectByName('Coastal traffic and parked vehicles').children.filter(o=>o.userData.cityVehicleId);
      if(actors.length!==pose.fleetActors.length||pose.fleetActors.some(r=>!actors.some(
        o=>o.userData.fleetSlot===r.slot&&o.userData.cityVehicleId===r.model&&delta(o.matrixWorld.elements,r.world)<1e-7)))
        throw Error('Fleet position mismatch.');
      const bytesSHA=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),c=>c.toString(16).padStart(2,'0')).join('');
      const paths=performance.getEntriesByType('resource').map(r=>new URL(r.name).pathname);
      for(const [file,expected] of Object.entries(recipe.fleetFiles)){
        const remote='/assets/vehicles/city-sample/'+file;
        if(!paths.includes(remote)||await bytesSHA(await (await fetch(remote)).arrayBuffer())!==expected)throw Error('Private file mismatch '+file);
      }
      const data=await (await fetch('/assets/lighting/coastal-irradiance.bin.gz')).arrayBuffer();
      if(![recipe.fieldSHA256,recipe.decodedFieldSHA256].includes(await bytesSHA(data)))throw Error('Field mismatch.');
      const state=a.atmosphere.state, lighting=recipe.weather[weather];
      if(state.wind!==lighting.wind||state.wetness!==lighting.wetness||a.renderer.toneMappingExposure!==lighting.exposure)
        throw Error('Lighting controls mismatch.');
      if(!paths.includes(lighting.skyFile)||
        await bytesSHA(await (await fetch(lighting.skyFile)).arrayBuffer())!==lighting.skySHA256)
        throw Error('HDR source mismatch.');
      a.pipeline.resetHistory();
      for(let i=0;i<64;i++) {a.pipeline.render();await new Promise(requestAnimationFrame);}
      return {adapter:d.adapter,commit:d.commit,quality:d.quality,wind:state.wind,wetness:state.wetness,
        exposure:a.renderer.toneMappingExposure,sunDirection:state.sunDirection.toArray(),settleFrames:64,
        camera:a.camera.matrixWorld.toArray(),lens:a.camera.projectionMatrix.toArray(),resources:paths.filter(n=>n.includes('/city-sample/'))};
    },{pose,weather,recipe,sourceCommit});
    const frame=await page.locator('canvas#world').screenshot();
    await writeFile(path.join(out,label+'.png'),frame);
    const samples=await page.evaluate(async ({pose,width,height})=>{
      const a=window.__BIOTA_TRANSPORT__, output={};
      for(const channel of ['albedo','normals','direct','indirect','reflections','beauty-opaque']){
        const b=await a.captureLinear(channel);
        if(b.width!==width||b.height!==height||b.rowOrder!=='top-down'||b.channels!==4)throw Error('Mismatched AOV '+channel);
        output[channel]=pose.receivers.filter(w=>w.visible).map(w=>{
          const [x,y]=w.pixel.map(Math.round), k=4*(y*width+x), rgba=Array.from(b.data.subarray(k,k+4));
          if(!rgba.every(Number.isFinite)||rgba[3]<.99)throw Error('Invalid covered sample '+channel+'/'+w.index);
          return {index:w.index,x,y,rgba};
        });
      }
      return output;
    },{pose,width:recipe.width,height:recipe.height});
    await writeFile(path.join(out,label+'.json'),JSON.stringify({label,bundle,frameSHA256:hash(frame),...id,samples},null,2)+'\n');
    console.log(label);
  }
} finally {await browser.close();}
