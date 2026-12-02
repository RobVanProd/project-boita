/** First controllable 60-second production tour and two complete-route-warmed foreground traversals. */
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

const [base,output,expected]=process.argv.slice(2);
const url=new URL(base);
if(!['localhost','127.0.0.1'].includes(url.hostname)||!output||!/^[a-f0-9]{64}$/.test(expected))throw Error('Supply local release, new results directory and exact runtime SHA-256');
url.search=new URLSearchParams({quality:'high',preset:'V6',weather:'wet',time:'42',freeze:'1',hideUI:'1'});
const width=1920,height=1080;
await mkdir(output,{recursive:true});
const save=(file,data)=>writeFile(path.join(output,file),JSON.stringify(data)+'\n');
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.bringToFront();
  const emptyPage=await page.evaluate(async()=>{
    const times=[];let previous=await new Promise(requestAnimationFrame);
    for(let i=0;i<120;i++){
      const next=await new Promise(requestAnimationFrame);times.push(next-previous);previous=next;
    }
    return {intervals:times,focused:document.hasFocus(),visibility:document.visibilityState,screen:[screen.width,screen.height]};
  });
  await save('empty-page.json',emptyPage);
  if(!emptyPage.focused||emptyPage.visibility!=='visible')throw Error('Foreground cadence control unavailable');
  await page.addInitScript(()=>{
    const clock=()=>performance.now();
    const receipt=window.__tourGate={readyAt:null,initial:null,promise:null,focusChanges:[]};
    for(const event of ['blur','focus','visibilitychange'])addEventListener(event,()=>receipt.focusChanges.push({at:clock(),event}));
    const capture=async(reset)=>{
      const app=window.__BIOTA__;
      if(reset){app.freeze(true);app.setTime(42);app.setPreset('V6');}
      if(!app.ready||!document.hasFocus()||document.visibilityState!=='visible')throw Error('Production tour is not interactive in the foreground');
      const longTasks=[];
      const observed=new PerformanceObserver(records=>longTasks.push(...records.getEntries()));
      observed.observe({type:'longtask'});
      app.resetTelemetry();const start=clock();app.freeze(false);
      const first=await new Promise(resolve=>requestAnimationFrame(raf=>resolve({raf,deliveredAt:clock()})));
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,first.raf+60030-clock())));
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
      app.freeze(true);const end=clock();
      longTasks.push(...observed.takeRecords());observed.disconnect();
      return {start,first,end,focused:document.hasFocus(),visibility:document.visibilityState,
        focusChanges:receipt.focusChanges.filter(f=>f.at>=start&&f.at<=end),
        longTasks:longTasks.map(t=>({start:t.startTime-start,duration:t.duration})),diagnostics:app.getDiagnostics(true)};
    };
    window.__beginWarmTour=()=>{receipt.promise=capture(true)};
    const observer=new MutationObserver(()=>{
      const app=window.__BIOTA__;
      if(receipt.readyAt!==null||!app?.ready||!document.getElementById('loading')?.hidden)return;
      observer.disconnect();receipt.readyAt=clock();
      receipt.initial=performance.getEntriesByType('measure').filter(m=>m.name.startsWith('biota-')).map(m=>({name:m.name,start:m.startTime,duration:m.duration,detail:m.detail}));
      receipt.promise=capture(false);
    });
    observer.observe(document,{subtree:true,attributes:true,attributeFilter:['hidden']});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});
  const module=await page.locator('script[src]').first().getAttribute('src');
  const sha256=createHash('sha256').update(await(await page.request.get(new URL(module,url).href)).body()).digest('hex');
  if(sha256!==expected)throw Error('Unexpected release '+sha256);
  await page.waitForFunction(()=>Number.isFinite(window.__tourGate?.readyAt)||document.querySelector('#unsupported')?.hidden===false,null,{timeout:240000});
  for(const label of ['first','warm-1','warm-2']){
    if(label!=='first')await page.evaluate(()=>window.__beginWarmTour());
    const run=await page.evaluate(async()=>{
      const s=window.__tourGate;if(!s.promise)throw Error(document.getElementById('unsupported-message')?.textContent||'No interactive tour');
      return {readyAt:s.readyAt,startup:s.initial,...await s.promise};
    });
    const d=run.diagnostics;
    if(!run.focused||run.visibility!=='visible'||run.focusChanges.some(e=>e.event==='blur')||!d.ready||d.backend!=='webgpu'||d.adapter?.architecture!=='rdna-3'||
      d.quality!=='high'||d.internalResolution.width!==width||d.internalResolution.height!==height||!d.assets.some(a=>a.id.startsWith('city-sample-city-')&&a.count>0)||
      d.errors.length||d.geometryErrors.length||d.assetErrors.length||d.telemetry.droppedSamples||d.telemetry.invalidSamples||d.telemetry.elapsedMs<60000||errors.length)throw Error('Invalid tour '+JSON.stringify({label,focus:run.focusChanges,errors:[...errors,...d.errors,...d.assetErrors],elapsed:d.telemetry.elapsedMs}));
    const data={url:url.href,sha256,width,height,weather:'wet',quality:d.quality,adapter:d.adapter,errors,label,emptyPage:'empty-page.json',...run};
    await save('tour-'+label+'.json',data);console.log(label,d.telemetry.sampleCount,d.telemetry.fps,d.telemetry.frameIntervalMs);
  }
}finally{await browser.close();}
