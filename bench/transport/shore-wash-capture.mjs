/** Matched native shoreline render and G-buffer witnesses. */
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const [base, destination, expectedBundle, implementation] = process.argv.slice(2);
const url = new URL(base);
if (!['127.0.0.1','localhost'].includes(url.hostname) || !destination ||
    !/^[a-f0-9]{64}$/.test(expectedBundle ?? '') || !['ribbon','surface'].includes(implementation)) {
  throw Error('Supply the loopback URL, unused output directory, served module hash and ribbon or surface mode.');
}

const output = path.resolve(destination);
const registration = new URL('./shore-contact-poses.json', import.meta.url);
const poses = JSON.parse(await readFile(registration,'utf8'));
const roi = { x:0, y:190, w:1344, h:400 };
const sha = data => createHash('sha256').update(data).digest('hex');

await mkdir(output);
url.search = new URLSearchParams({
  preset:'V3', weather:'noon', quality:'high', time:'42', freeze:'1', hideUI:'1', transportFixture:'1',
});
const browser = await chromium.launch({channel:'chrome', headless:false});
try {
  const page = await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', entry => {
    if (entry.type()==='error' && !entry.text().includes('favicon.ico')) errors.push(entry.text());
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.bringToFront();
  await page.waitForFunction(() => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden===false,
    null, {timeout:180000});
  if (!await page.evaluate(() => window.__BIOTA__?.ready)) {
    throw Error('Opening failed '+JSON.stringify({errors, message:await page.locator('#unsupported-message').innerText()}));
  }
  const module = await page.locator('script[src]').first().getAttribute('src');
  const bundle = sha(await (await page.request.get(new URL(module,url).href)).body());
  if (bundle!==expectedBundle) throw Error('Unexpected release '+bundle);
  await page.locator('#show-ui').evaluate(element => element.style.visibility='hidden');

  const runtime = await page.evaluate(async implementation => {
    const app=window.__BIOTA__, t=window.__BIOTA_TRANSPORT__, r=t.renderer, p=t.pipeline;
    const d=app.getDiagnostics(false);
    if (d.sourceDirty!==false || d.backend!=='webgpu' || d.adapter.vendor!=='amd' ||
        d.adapter.architecture!=='rdna-3' || d.quality!=='high' || d.errors.length ||
        d.assetErrors.length || d.geometryErrors.length ||
        [d.internalResolution,d.outputResolution].some(res=>res.width!==1920 || res.height!==1080) ||
        !d.assets.some(a=>a.id==='city-sample-city-04' && a.count>0)) throw Error('Invalid native build');
    const strip=t.scene.getObjectByName('Shallow breakers');
    const sea=t.scene.getObjectByName('Continuous analytic coastal surface');
    if (!sea?.material || (implementation==='ribbon') !== Boolean(strip?.material)) {
      throw Error('The shoreline implementation differs from the requested capture.');
    }

    const shutOff = implementation==='ribbon' ? strip.material.opacityNode : sea.material.shoreFoamCoverageNode;
    const material = implementation==='ribbon' ? strip.material : sea.material;
    const draw=r.getAnimationLoop();
    await r.setAnimationLoop(null);
    const light=p.screenLight, originalUpdate=light.updateBefore;
    let phase=0;
    light.updateBefore=function(frame){
      const controlled=Object.create(frame);
      controlled.frameId=phase;
      return originalUpdate.call(this,controlled);
    };
    window.__probeShore = async (pose, variant) => {
      await t.setWeather(pose.weather);
      app.setTime(42);
      const { camera, controls }=t;
      // Transfer the tracked boat preset to the same manual camera path used by OrbitControls.
      controls.dispatchEvent({type:'start'});
      controls.minPolarAngle=0; controls.maxPolarAngle=Math.PI;
      controls.minDistance=0; controls.maxDistance=Infinity;
      camera.position.fromArray(pose.eye);
      controls.target.fromArray(pose.target);
      camera.lookAt(controls.target);
      camera.fov=pose.fov; camera.near=pose.near; camera.far=pose.far;
      camera.updateProjectionMatrix();
      controls.update();

      const signal = variant==='zero' ? shutOff.mul(0) : shutOff;
      if (implementation==='ribbon') {
        strip.visible=variant!=='hidden';
        material.opacityNode=signal;
      } else {
        material.shoreFoamCoverageNode=signal;
      }
      material.needsUpdate=true;
      p.resetHistory();
      p.temporal._jitterIndex=0;
      phase=0;
      const start=performance.now();
      for (let i=0;i<32;i++) {
        await new Promise(requestAnimationFrame);
        draw(start+i*1000/30);
        phase++;
      }
      const run=app.getDiagnostics(false);
      if (run.errors.length || run.geometryErrors.length || run.assetErrors.length || run.time!==42
          || run.weather!==pose.weather) throw Error('Unexpected captured state');
      const aligned = (actual, expected) => actual.every((value,i) => Math.abs(value-expected[i])<1e-9);
      if (!aligned(camera.position.toArray(),pose.eye) || !aligned(controls.target.toArray(),pose.target)
          || camera.fov!==pose.fov || camera.near!==pose.near || camera.far!==pose.far) {
        throw Error('The production camera did not retain the registered shoreline pose.');
      }
      return {
        camera:t.camera.matrixWorld.toArray(), projection:t.camera.projectionMatrix.toArray(),
        eye:camera.position.toArray(), target:controls.target.toArray(), sky:t.atmosphere.skyAsset.id,
        exposure:r.toneMappingExposure, sun:t.atmosphere.state.sunDirection.toArray(),
        wind:t.atmosphere.state.wind, wetness:t.atmosphere.state.wetness,
        drawCalls:run.drawCalls, triangles:run.triangles,
      };
    };
    return {commit:d.commit, backend:d.backend, adapter:d.adapter, seed:d.seed, time:d.time,
      resolution:d.internalResolution, profile:d.quality, browser:navigator.userAgent};
  },implementation);

  const report = {implementation,bundle,registration:sha(await readFile(registration)),roi,runtime,captures:{}};
  const variants = implementation==='ribbon' ? ['authored','hidden','zero'] : ['authored','zero'];
  for(const pose of poses) for(const variant of variants) {
    const state = await page.evaluate(([camera,mechanism])=>window.__probeShore(camera,mechanism),[pose,variant]);
    const buffers = await page.evaluate(async region => {
      const t=window.__BIOTA_TRANSPORT__, r=t.renderer, p=t.pipeline, scene=p.scenePass.renderTarget;
      const passes=[['primary',scene,0],['lit',p.litTarget.renderTarget,0],
        ...['transport','normal','velocity'].map(key=>[key,scene,scene.textures.findIndex(tex=>tex.name===key)])];
      const result={};
      await r.backend.device.queue.onSubmittedWorkDone();
      for (const [key,target,attachment] of passes) {
        if (attachment<0) throw Error('Missing native attachment '+key);
        const values=await r.readRenderTargetPixelsAsync(target,region.x,region.y,region.w,region.h,attachment);
        const raw=new Uint8Array(values.buffer,values.byteOffset,values.byteLength);
        if (raw.length!==region.w*region.h*8) throw Error('Unregistered float16 buffer format '+key);
        let encoded='';
        for(let i=0;i<raw.length;i+=8192) encoded+=String.fromCharCode(...raw.subarray(i,i+8192));
        result[key]=btoa(encoded);
      }
      return result;
    },roi);
    const id = pose.id+'-'+variant, slices={};
    for (const [key,data] of Object.entries(buffers)) {
      const bytes=Buffer.from(data,'base64'), file=id+'-'+key+'.f16';
      await writeFile(path.join(output,file),bytes);
      slices[key]={file,sha256:sha(bytes)};
    }
    const file=id+'.png', rgba=await page.screenshot({path:path.join(output,file)});
    report.captures[id]={state,slices,image:{file,sha256:sha(rgba)}};
    await writeFile(path.join(output,'registration.json'),JSON.stringify(report,null,2)+'\n');
    console.log('Captured',id);
  }
  if(errors.length)throw Error(errors.join('\n'));
} finally {
  await browser.close();
}
