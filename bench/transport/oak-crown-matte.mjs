/** Measure settled optical coverage using the production temporal resolve at four registered poses. */
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';

const [base,fixtures,out,...modes]=process.argv.slice(2);
if(!out || !['127.0.0.1','localhost'].includes(new URL(base).hostname) ||
   !modes.length || modes.some(m=>!['raw','fitted','footprint'].includes(m)))
  throw Error('Use LOCAL_OAK_PAGE FROZEN_FIXTURES OUTPUT raw fitted footprint');
const registered=['back','front','quarter','overcast'];
const lights=process.env.BIOTA_OAK_MATTE_CASES?.split(',') ?? registered;
if(!lights.length || lights.some(l=>!registered.includes(l)) || new Set(lights).size!==lights.length)
  throw Error('Select distinct registered crown directions');
const poses={};
for(const key of lights) {
  const fixture=path.join(fixtures,key);
  poses[key]={camera:JSON.parse(await readFile(path.join(fixture,'scene.json'),'utf8')).camera,
    geometry:createHash('sha256').update(await readFile(path.join(fixture,'geometry.bin'))).digest('hex')};
  for(const mode of modes)await mkdir(path.join(out,mode,key),{recursive:true});
}
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:320,height:180},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.location().url+' '+m.text());});
  const url=new URL(base);
  url.search=new URLSearchParams({quality:'high',weather:'noon',preset:'V2',transportFixture:'1',time:'42',freeze:'1',hideUI:'1'});
  await page.exposeFunction('saveMatte',async(mode,light,name,bytes)=>{
    if(!modes.includes(mode)||!lights.includes(light)||!['coverage-resolved','coverage-resolved-mean','coverage-resolved-cycle','coverage-phases','coverage-preAA','coverage-scene','albedo','without-leaves'].includes(name))
      throw Error('Invalid capture manifest');
    await writeFile(path.join(out,mode,light,'mid-'+name+(name==='coverage-phases'?'.u8':'.f32')),Buffer.from(bytes,'base64'));
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:160000});
  const receipt=await page.evaluate(async({poses,modes,invert,recordPhases})=>{
    const app=window.__BIOTA_TRANSPORT__,study=await window.__OAK_OPEN__(), rows=[];
    const diagnostics=window.__BIOTA__.getDiagnostics(false);
    if(diagnostics.backend!=='webgpu'||!diagnostics.adapter.vendor||/swiftshader|software|llvmpipe/i.test(JSON.stringify(diagnostics.adapter)))
      throw Error('Hardware WebGPU required');
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>{app.pipeline.render();r();}));
    const save=async(mode,light,key,data)=>{
      if(!data.every(Number.isFinite))throw Error('Invalid matte');
      const reader=new FileReader(),blob=new Blob([data]);
      const bytes=await new Promise(r=>{reader.onload=()=>r(reader.result.split(',')[1]);reader.readAsDataURL(blob);});
      await window.saveMatte(mode,light,key,bytes);
    };
    for(const [light,fixture] of Object.entries(poses)){
      const weather=light==='overcast'?'overcast':'noon';
      if(app.atmosphere.state.weather!==weather)await app.atmosphere.setWeather(weather);
      window.__BIOTA__.setTime(42);window.__OAK_CLOCK__(42);
      study.setCamera(light,'mid');
      app.camera.matrixWorld.fromArray(fixture.camera.world);
      app.camera.matrixWorld.decompose(app.camera.position,app.camera.quaternion,app.camera.scale);
      app.camera.updateMatrixWorld(true);
      if(!app.camera.projectionMatrix.toArray().every((v,i)=>Math.abs(v-fixture.camera.projection[i])<1e-12))
        throw Error('Lens mismatch in '+light);
      let geometry;
      await study.export(async(name,value)=>{
        if(name==='geometry.bin') {
          const buffer=value instanceof Blob?await value.arrayBuffer():value;
          geometry=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),i=>i.toString(16).padStart(2,'0')).join('');
        }
      });
      if(geometry!==fixture.geometry)throw Error('Wind or asset geometry differs in '+light);
      for(const mode of modes){
        await study.setSprigFilter(mode);
        const phaseFractions=[],phaseSamples=[];
        const restore=study.beginFoliageMatte(invert);
        try{
          // Reseed after the new node material's first compiled output exists.
          for(let i=0;i<4;i++)await frame();
          app.pipeline.resetHistory();
          const preAA=new Float32Array(320*180*4), scene=new Float32Array(preAA.length);
          const resolvedMean=new Float32Array(preAA.length);
          const target=app.pipeline.temporal._resolveRenderTarget;
          if(target.width!==320||target.height!==180||target.texture.name!=='TRAANode.resolve')throw Error('Wrong target');
          const cycle=new Float32Array(preAA.length),seen=new Set();
          // Optional packed per-pixel occupancy (0–255) for offline static-sampling controls.
          const stack=recordPhases?new Uint8Array(32*320*180):null;
          let values;
          async function linear(target){
            const data=await app.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
            return new Float32Array(new Float16Array(data.buffer,data.byteOffset,data.length));
          }
          for(let i=0;i<72;i++){
            const jitter=app.pipeline.temporal._jitterIndex;
            await frame();
            if(i<40)continue;
            const main=await linear(app.pipeline.scenePass.renderTarget);
            const pre=await linear(app.pipeline.litTarget.renderTarget);
            values=await linear(target);
            for(let j=0;j<main.length;j++){
              preAA[j]+=pre[j]/32;scene[j]+=main[j]/32;resolvedMean[j]+=values[j]/32;
            }
            const first=!seen.has(jitter);
            if(first){seen.add(jitter);for(let j=0;j<values.length;j++)cycle[j]+=values[j];}
            const sums=[0,0],primary=[0,0];
            if(stack)for(let px=0;px<320*180;px++){
              const v=main[px*4];
              stack[(i-40)*320*180+px]=Math.round((invert?1-v:v)*255);
            }
            for(let y=0;y<110;y++)for(let x=0;x<320;x++){
              const v=values[(320*y+x)*4];
              const index=(320*y+x)*4,region=x<160?0:1;
              sums[region]+=invert?1-v:v;
              primary[region]+=invert?1-main[index]:main[index];
            }
            phaseFractions.push(sums.map(v=>v/(160*110)));
            phaseSamples.push({jitter,primary:primary.map(v=>v/(160*110)),resolved:phaseFractions.at(-1)});

          }
          if(seen.size!==31||phaseSamples[0].jitter!==phaseSamples.at(-1).jitter)
            throw Error('Period differs from pinned 31-step temporal sequence');
          for(let j=0;j<cycle.length;j++)cycle[j]/=seen.size;
          if(invert)for(const plane of [preAA,scene,values,resolvedMean,cycle])
            for(let j=0;j<plane.length;j++)if(j%4!==3)plane[j]=1-plane[j];
          await save(mode,light,'coverage-preAA',preAA);
          await save(mode,light,'coverage-scene',scene);
          await save(mode,light,'coverage-resolved',values);
          await save(mode,light,'coverage-resolved-mean',resolvedMean);
          await save(mode,light,'coverage-resolved-cycle',cycle);
          if(stack)await save(mode,light,'coverage-phases',stack);
        }finally{restore();}
        for(const name of ['albedo','without-leaves']){
          study.leaves.visible=name==='albedo';
          try{
            await app.captureLinear('albedo');
            await save(mode,light,name,(await app.captureLinear('albedo')).data);
          }finally{study.leaves.visible=true;}
        }
        rows.push({light,mode,invert,geometry,settledFrames:[40,71],phaseFractions,phaseSamples,wind:app.atmosphere.state.wind,camera:app.camera.matrixWorld.toArray()});
      }
    }
    return {adapter:diagnostics.adapter,rows};
  },{modes,poses,invert:process.env.BIOTA_OAK_INVERT_MATTE==="1",recordPhases:process.env.BIOTA_OAK_RECORD_PHASES==="1"});
  if(errors.length)throw Error(errors.join('\n'));
  const bundle=await page.locator('script[src]').first().getAttribute('src');
  receipt.bundle=createHash('sha256').update(await (await page.request.get(new URL(bundle,url).href)).body()).digest('hex');
  await writeFile(path.join(out,'native.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log(receipt.bundle,receipt.rows.length,'registered captures');
}finally{await browser.close();}
