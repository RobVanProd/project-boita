import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {installGPUTimestamps} from './world-timestamps.mjs';

const [host,out,expected]=process.argv.slice(2),url=new URL(host);
if(!['127.0.0.1','localhost'].includes(url.hostname)||!out||!expected)throw Error('Expected preview, output and SHA');
url.search=new URLSearchParams({preset:'V0',quality:'high',weather:'night',time:'42',freeze:'1',transportFixture:'1',hideUI:'1'});
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.addInitScript(installGPUTimestamps);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:210000});
  const src=await page.locator('script[src]').first().getAttribute('src'),bundle=createHash('sha256').update(await(await page.request.get(new URL(src,url).href)).body()).digest('hex');
  if(bundle!==expected)throw Error('Unexpected production bundle');
  const info=await page.evaluate(async()=>{
    const t=window.__BIOTA_TRANSPORT__,a=window.__BIOTA__,d=a.getDiagnostics(false),r=t.renderer;
    if(!d.ready||d.backend!=='webgpu'||d.adapter.architecture!=='rdna-3'||!document.hasFocus())throw Error('Expected focused production hardware');
    const draw=r.getAnimationLoop();await r.setAnimationLoop(null);let clock=performance.now(),phase=0;
    const gi=t.pipeline.screenLight,update=gi.updateBefore;gi.updateBefore=function(f){const g=Object.create(f);g.frameId=phase;return update.call(this,g)};
    window.__motionStep=async()=>{await new Promise(requestAnimationFrame);clock+=1000/30;draw(clock);phase++;};
    window.__motionReset=()=>{a.freeze(true);a.setPreset('V2');a.setTime(42);t.pipeline.temporal._jitterIndex=0;phase=0;};
    window.__resumeProduction=()=>r.setAnimationLoop(draw);
    return {source:d.commit,adapter:d.adapter,internal:d.internalResolution,output:d.outputResolution};
  });
  const receipt={bundle,info,weather:{}};
  for(const w of ['night','wet','noon','dusk']){
    const result=await page.evaluate(async weather=>{
      const t=window.__BIOTA_TRANSPORT__,a=window.__BIOTA__,r=t.renderer;
      await t.setWeather(weather);window.__motionReset();for(let i=0;i<32;i++)await window.__motionStep();
      a.setPreset('V0');a.freeze(false);const samples=[],images={};
      const crop=document.createElement('canvas');crop.width=576;crop.height=248;const ctx=crop.getContext('2d');
      for(let n=1;n<=75;n++){
        await window.__motionStep();
        if([1,15,45,75].includes(n)){
          ctx.drawImage(r.domElement,680,700,576,248,0,0,576,248);images[n]=crop.toDataURL().split(',')[1];
          samples.push({frame:n,time:a.getDiagnostics(false).time,eye:t.camera.matrixWorld.toArray(),projection:t.camera.projectionMatrix.toArray(),fleet:t.fleetDetail()});
        }
      }
      a.freeze(true);
      let timing;
      if(weather==='night'){
        // Arm after the full moving trajectory, then include 32 ordinary draws without readbacks.
        const tap=t.pipeline.temporal,original=tap.updateBefore;tap.updateBefore=function(f){window.__biotaPassName='TRAA';try{return original.call(this,f)}finally{window.__biotaPassName=''}};
        try{a.freeze(false);window.__worldTimes.arm();for(let i=0;i<34;i++)await window.__motionStep();timing=await window.__worldTimes.collect(24);a.freeze(true)}finally{tap.updateBefore=original;}
      }
      return {samples,images,timing,errors:a.getDiagnostics(false).errors};
    },w);
    if(result.errors.length||errors.length)throw Error([...result.errors,...errors].join('\n'));
    const {images,...stats}=result;receipt.weather[w]=stats;
    for(const [key,image]of Object.entries(images)) await writeFile(path.join(out,w+'-'+key+'.png'),Buffer.from(image,'base64'));
    await writeFile(path.join(out,'motion.json'),JSON.stringify(receipt,null,2));
    console.log('Checked',w);
  }
  const clip=await page.evaluate(async()=>{
    const t=window.__BIOTA_TRANSPORT__,a=window.__BIOTA__;await t.setWeather('night');window.__motionReset();a.setPreset('V0');for(let i=0;i<32;i++)await window.__motionStep();
    await window.__resumeProduction();await new Promise(requestAnimationFrame);
    const stream=t.renderer.domElement.captureStream(60),rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:16000000}),chunks=[];
    rec.ondataavailable=e=>chunks.push(e.data);const done=new Promise(resolve=>rec.onstop=resolve);rec.start();a.freeze(false);const start=performance.now(),times=[];
    while(performance.now()-start<6000)times.push(await new Promise(requestAnimationFrame));a.freeze(true);rec.stop();await done;stream.getTracks().forEach(track=>track.stop());
    const data=await new Promise(res=>{const reader=new FileReader();reader.onload=()=>res(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks))});return {times,start,data,time:a.getDiagnostics(false).time};
  });
  const {data,...details}=clip;receipt.live=details;await writeFile(path.join(out,'night.webm'),Buffer.from(data,'base64'));
  if(errors.length)throw Error(errors.join('\n'));
  await writeFile(path.join(out,'motion.json'),JSON.stringify(receipt,null,2));
}finally{await browser.close();}
