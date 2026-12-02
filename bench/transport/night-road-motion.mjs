/** Capture the issued render targets of an ordinary registered night chase, before any subsequent draw. */
import {chromium} from 'playwright';
import {mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';

const [origin,out,expected,weather='night']=process.argv.slice(2);
const url=new URL(origin);
if(!['localhost','127.0.0.1'].includes(url.hostname)||!out||!expected) throw Error('Expected local URL, output folder and module SHA-256');
url.search=new URLSearchParams({preset:'V0',time:'42',freeze:'1',quality:'high',hideUI:'1',transportFixture:'1',weather});
const width=1920,height=1080,roi={x:680,y:700,w:576,h:248};
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
  const src=await page.locator('script[src]').first().getAttribute('src');
  const bundle=createHash('sha256').update(await(await page.request.get(new URL(src,url).href)).body()).digest('hex');
  if(bundle!==expected)throw Error('Unexpected runtime '+bundle);
  const details=await page.evaluate(async()=>{
    const app=window.__BIOTA__, scene=window.__BIOTA_TRANSPORT__,r=scene.renderer, pipeline=scene.pipeline;
    const draw=r.getAnimationLoop();if(!app.ready||!draw)throw Error('Production animation callback unavailable');
    await r.setAnimationLoop(null);
    let clock=performance.now(),phase=0;
    const gi=pipeline.screenLight, update=gi.updateBefore;
    gi.updateBefore=function(frame){const tick=Object.create(frame);tick.frameId=phase;return update.call(this,tick)};
    window.__chaseStep=async()=>{await new Promise(requestAnimationFrame);clock+=1000/30;draw(clock);phase++;};
    window.__chaseReset=()=>{app.freeze(true);app.setPreset('V0');app.setTime(42);pipeline.temporal._jitterIndex=0;phase=0;};
    const d=app.getDiagnostics(false);
    if(d.backend!=='webgpu'||d.adapter.architecture!=='rdna-3'||d.outputResolution.width!==1920||!document.hasFocus())throw Error('Native 1080p focused WebGPU required');
    return {source:d.commit,backend:d.backend,adapter:d.adapter,preset:d.preset,weather:d.weather,profile:d.quality,seed:d.seed};
  });
  const receipt={bundle,details,roi,seconds:42,step:1/30,samples:[]};
  for(const variant of ['motion','cut']){
    await page.evaluate(async variant=>{
      const a=window.__BIOTA__;
      window.__chaseReset();
      if(variant==='cut')a.setPreset('V2');
      for(let i=0;i<32;i++)await window.__chaseStep();
      if(variant==='cut')a.setPreset('V0');
      a.freeze(false);
    },variant);
    for(const [i,frames] of [['start',1],['moving',14],['settled',32]]){
      const result=await page.evaluate(async({frames,freeze,roi})=>{
        const a=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__,p=t.pipeline,r=t.renderer;
        if(freeze)a.freeze(true);
        for(let i=0;i<frames;i++)await window.__chaseStep();
        const parts={};
        const bytes64=bytes=>{let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out)};
        const canvas=document.createElement('canvas');canvas.width=roi.w;canvas.height=roi.h;
        canvas.getContext('2d').drawImage(r.domElement,roi.x,roi.y,roi.w,roi.h,0,0,roi.w,roi.h);
        parts['display.png']=canvas.toDataURL().split(',')[1];
        for(const [name,target,index] of [['scene',p.scenePass.renderTarget,0],['lit',p.litTarget.renderTarget,0],['resolved',p.temporal._resolveRenderTarget,0],['velocity',p.scenePass.renderTarget,p.scenePass.renderTarget.textures.findIndex(t=>t.name==='velocity')]]){
          if(index<0)throw Error('Missing '+name);
          const values=await r.readRenderTargetPixelsAsync(target,roi.x,roi.y,roi.w,roi.h,index);
          if(values.byteLength!==roi.w*roi.h*8)throw Error('Unexpected '+name+' length '+values.byteLength);
          parts[name+'.f16']=bytes64(new Uint8Array(values.buffer,values.byteOffset,values.byteLength));
        }
        const d=a.getDiagnostics(false);
        return {parts,state:{camera:t.camera.matrixWorld.toArray(),projection:t.camera.projectionMatrix.toArray(),time:d.time,fleet:t.fleetDetail(),errors:d.errors}};
      },{frames,freeze:i==='settled',roi});
      const name=variant+'-'+i;
      for(const [file,encoded] of Object.entries(result.parts))await writeFile(path.join(out,name+'-'+file),Buffer.from(encoded,'base64'));
      if(result.state.errors.length||errors.length)throw Error([...result.state.errors,...errors].join('\n'));
      receipt.samples.push({name,...result.state});
      await writeFile(path.join(out,'capture.json'),JSON.stringify(receipt,null,2)+'\n');
    }
  }
  if(process.argv.includes('--lights') && weather==='night'){
    // Measure the original direct surfaces at one fixed instant, before TRAA can mix the controls.
    const lightAudit=await page.evaluate(async()=>{
      const t=window.__BIOTA_TRANSPORT__,p=t.pipeline,r=t.renderer;
      window.__chaseReset();await window.__chaseStep();
      const beams=[];t.scene.traverseVisible(o=>{if(o.isSpotLight)beams.push(o)});
      const bounds=[['rear-paint',866,697,160,42],['rear-plate',945,787,32,7],['approaching-front',1325,605,176,55],['road',736,875,288,110]];
      const result=[];
      for(const disabled of [null,...beams.filter(b=>b.name==='vehicle-low-beam'),'fixed']){
        const original=p.render;
        p.render=function(){
          const changed=beams.filter(b=>b===disabled || (disabled==='fixed' && b.name!=='vehicle-low-beam')).map(b=>[b,b.intensity]);
          for(const [b] of changed)b.intensity=0;
          p.temporal._jitterIndex=0;
          try{return original.call(this)}finally{for(const [b,v] of changed)b.intensity=v;}
        };
        try{await window.__chaseStep()}finally{p.render=original;}
        const regions={};
        for(const [label,x,y,w,h] of bounds){
          const values=await r.readRenderTargetPixelsAsync(p.scenePass.renderTarget,x,y,w,h);
          const linear=new Float16Array(values.buffer,values.byteOffset,values.byteLength/2);
          const stride=Math.ceil(w*8/256)*128;
          const rgb=[0,0,0];
          for(let row=0;row<h;row++)for(let col=0;col<w;col++)for(let c=0;c<3;c++)rgb[c]+=linear[row*stride+4*col+c];
          regions[label]=rgb.map(v=>v/(w*h));
        }
        result.push({disabled:disabled===null?'none':disabled==='fixed'?'fixed':beams.indexOf(disabled),regions});
      }
      return {pose:t.camera.matrixWorld.toArray(),beams:beams.map(b=>({name:b.name,position:b.position.toArray(),target:b.target.position.toArray(),intensity:b.intensity})),bounds,result};
    });
    await writeFile(path.join(out,'lamp-isolation.json'),JSON.stringify(lightAudit,null,2)+'\n');
  }
}finally{await browser.close()}
