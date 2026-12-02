/** Wet surfaces in the actual overcast light, measured through two unmodified street bundles. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';

const [before, after, output] = process.argv.slice(2);
if (!output || ![before, after].every(url => ['127.0.0.1','localhost'].includes(new URL(url).hostname)))
  throw Error('Expected two loopback build URLs and an evidence directory.');
const poses = {
  whole: {eye:[-33.1,4.50,-30.5], target:[-30.5,3.88,-20.7], fov:53},
  close: {eye:[-30.18,3.415,-21.77], target:[-29.08,2.79,-22.85], fov:43},
};
const browser = await chromium.launch({channel:'chrome',headless:true});
const report = {}, reference = new Map();
try {
  for (const [name, base] of Object.entries({before,after})) {
    const directory = path.join(output,name); await mkdir(directory,{recursive:true});
    const ctx = await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type()==='error' || (m.type()==='warning' && /THREE.TSL|shader module|pipeline validation/i.test(m.text()))) errors.push(m.text()); });
    const url = new URL(base);
    url.search = new URLSearchParams({weather:'overcast',preset:'V2',quality:'high',time:'42',hideUI:'1',freeze:'1',transportFixture:'1'});
    await page.route('**/__locked_verge_probe__/*', route => {
      const key = new URL(route.request().url()).pathname.split('/').at(-1);
      return route.fulfill({status:200,contentType:'application/octet-stream',body:reference.get(key)});
    });
    await page.goto(url.href);
    await page.waitForFunction(() => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden===false,null,{timeout:160000});
    const module = await page.locator('script[type=module][src]').first().getAttribute('src');
    const bytes = await (await page.request.get(new URL(module,base).href)).body();
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const record = await page.evaluate(async ({name}) => {
      const app=window.__BIOTA__, api=window.__BIOTA_TRANSPORT__, diagnostics=app.getDiagnostics(false);
      if (!app.ready || diagnostics.backend!=='webgpu' || diagnostics.weather!=='overcast' || diagnostics.time!==42 || !diagnostics.frozen)
        throw Error('Incorrect capture state '+JSON.stringify(diagnostics.errors));
      api.stopLoop();
      const {atmosphere:a,renderer:r,field,pipeline,scene} = api;
      const materialNodes = {}, wanted = ['photographic-turf-soil-and-shore','travel-worn-road-asphalt','walk-brushed-concrete'];
      scene.traverse(o => {
        for (const m of Array.isArray(o.material)?o.material:[o.material]) {
          if (!m || !wanted.includes(m.name) || materialNodes[m.name]) continue;
          const seen = new Set(), candidates = [];
          function visit(node) {
            if (!node?.isNode || seen.has(node)) return;
            seen.add(node);
            if (node.isUniformNode && node.value===0) candidates.push(node);
            for (const child of node.getChildren()) visit(child);
          }
          visit(m.colorNode);
          materialNodes[m.name] = candidates;
        }
      });
      // setTime runs the production systems at a zero simulation delta. It uploads the new
      // moisture to the materials while preserving lighting, wind and every actor transform.
      a.state.wetness=.85;
      app.setTime(42);
      const surfaceInput={};
      for (const key of wanted) {
        if (!materialNodes[key]?.some(node=>node.value===.85)) throw Error('Lost surface moisture input '+key);
        surfaceInput[key]=.85;
      }
      const hash=async(bytes)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
      // Capture the wet world once; the same baked scenery and sky reflections light both frames.
      // Diffuse probe coefficients already come from the shared world-space transfer field.
      const roadside=a.roadside;
      roadside.refresh(a.pmrem,a.probeSky,a.environmentRT.texture,a.sun,a.hemisphere,false,a.skyTransport.skyIrradiance);
      const targets={sky:a.environmentRT,local:roadside.target,coverage:roadside.coverageTarget};
      const probes={}, encoded={};
      for (const [key,target] of Object.entries(targets)) {
        const width=target.width,height=target.height,gpu=r.backend.get(target.texture);
        const format=gpu.textureDescriptorGPU.format;
        if (format!=='rgba16float') throw Error('Unknown probe pixel format '+format);
        const pitch=Math.ceil(8*width/256)*256;
        if (name==='after') {
          const copy=new Uint8Array(await (await fetch('/__locked_verge_probe__/'+key)).arrayBuffer());
          r.backend.device.queue.writeTexture({texture:gpu.texture},copy,{bytesPerRow:pitch},{width,height});
        }
        const view=await r.readRenderTargetPixelsAsync(target,0,0,width,height);
        const data=new Uint8Array(view.buffer,view.byteOffset,view.byteLength);
        probes[key]={width,height,format,sha256:await hash(data)};
        if (name==='before') {
          const parts=[];
          for(let k=0;k<data.length;k+=0x6000)parts.push(String.fromCharCode(...data.subarray(k,k+0x6000)));
          encoded[key]=btoa(parts.join(''));
        }
      }
      const settings={
        weather:a.state.weather,time:a.state.time,wind:a.state.wind,wetness:a.state.wetness,surfaceInput,
        exposure:r.toneMappingExposure,toneMapping:r.toneMapping,output:r.outputColorSpace,
        sky:a.skyAsset.id,skyAssetSha256:a.skyAsset.version,skyRadiance:a.skyRadiance.value,
        sun:a.state.sunDirection.toArray(),sunPower:a.sun.intensity,sunRGB:a.sun.color.toArray(),
        skyIrradiance:a.skyTransport.skyIrradiance.toArray(),fog:scene.fog.density,
        irradiance:{available:field.available,bytes:field.packed.byteLength,sha256:await hash(field.packed),scale:field.scale.value.toArray()},
        reflectionProbes:probes,dimensions:[r.domElement.width,r.domElement.height],adapter:diagnostics.adapter,
      };
      if(!settings.irradiance.available || settings.sky!=='kloofendal_overcast_puresky' || settings.wetness!==.85)
        throw Error('Missing overcast sky or wet ground');
      r.setAnimationLoop(()=>pipeline.render());
      return {settings,encoded};
    }, {name});
    for (const [key,encoded] of Object.entries(record.encoded)) reference.set(key,Buffer.from(encoded,'base64'));
    const matrices={};
    for (const [view,pose] of Object.entries(poses)) {
      matrices[view] = await page.evaluate(({pose,view}) => {
        const {camera,pipeline,atmosphere}=window.__BIOTA_TRANSPORT__;
        if(atmosphere.state.wetness!==.85)throw Error('Surface setting drifted');
        camera.position.fromArray(pose.eye);camera.lookAt(...pose.target);camera.fov=pose.fov;
        camera.updateProjectionMatrix();camera.updateMatrixWorld(true);pipeline.resetHistory();
        const corners=[];
        if(view==='whole')for (const z of [-26.8,-16.8]) for (const offset of [6.21,8.41]){
          const x=-34+9*Math.sin(z/108)+offset,ndc=camera.position.clone().set(x,2.825,z).project(camera);
          if(Math.abs(ndc.x)>=1||Math.abs(ndc.y)>=1||ndc.z<=0||ndc.z>=1)throw Error('Station corner cropped');
          corners.push(ndc.toArray());
        }
        return {world:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray(),projectedStationCorners:corners};
      },{pose,view});
      await page.evaluate(()=>new Promise(resolve=>{let n=64;const tick=()=>--n?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);}));
      await page.screenshot({path:path.join(directory,view+'.png'),style:'#show-ui {visibility:hidden!important}'});
    }
    if(name==='after'){
      // A separate sunny overview uses the street's own current scene reflections.
      await page.evaluate(async pose=>{
        const api=window.__BIOTA_TRANSPORT__,app=window.__BIOTA__,a=api.atmosphere;
        api.stopLoop();await api.setWeather('noon');app.setTime(42);
        a.roadside.refresh(a.pmrem,a.probeSky,a.environmentRT.texture,a.sun,a.hemisphere,false,a.skyTransport.skyIrradiance);
        if(a.state.wetness!==0 || a.state.weather!=='noon')throw Error('Incorrect sunny overview state');
        api.camera.position.fromArray(pose.eye);api.camera.lookAt(...pose.target);api.camera.fov=pose.fov;
        api.camera.updateProjectionMatrix();api.camera.updateMatrixWorld(true);api.pipeline.resetHistory();
        api.renderer.setAnimationLoop(()=>api.pipeline.render());
        await new Promise(resolve=>{let n=64;const tick=()=>--n?requestAnimationFrame(tick):resolve();requestAnimationFrame(tick);});
      },poses.whole);
      await page.screenshot({path:path.join(directory,'whole-noon.png'),style:'#show-ui {visibility:hidden!important}'});
    }
    assert.equal(errors.length,0,errors.join('\n'));
    report[name]={sha256,settings:record.settings,matrices,errors};
    await writeFile(path.join(directory,'control.json'),JSON.stringify(report[name],null,2));
    await ctx.close(); console.log(name,sha256,record.settings.sky);
  }
  assert.deepEqual(report.before.settings,report.after.settings,'Lighting or surface controls differ');
  assert.deepEqual(report.before.matrices,report.after.matrices,'Camera transforms differ');
  await writeFile(path.join(output,'matched-settings.json'),JSON.stringify({
    beforeSha256:report.before.sha256,afterSha256:report.after.sha256,settings:report.after.settings,
    poses,projectedStationCorners:report.after.matrices.whole.projectedStationCorners,
  },null,2)+'\n');
} finally { await browser.close(); }
