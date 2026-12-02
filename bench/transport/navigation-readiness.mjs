/** Cold/warm production navigation pairs with actual HTTP transfer and DOM readiness milestones. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [base,dir,expected] = process.argv.slice(2);
const url=new URL(base);
if (!['127.0.0.1','localhost'].includes(url.hostname) || !dir || !/^[0-9a-f]{64}$/.test(expected)) throw Error('Supply local build URL, new results folder and exact bundle digest');
url.search=new URLSearchParams({quality:'high'}); // ordinary default launch, camera and weather
await mkdir(dir,{recursive:true});
const folder=await mkdtemp(path.resolve(dir,'profiles-'));
const driver=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',
 "Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, DriverDate | ConvertTo-Json -Compress"],{encoding:'utf8'}));
const trials=[];
for(let i=1;i<=3;i++){
 const profile=path.join(folder,'pair-'+i);
 for(const condition of ['cold','warm']){
  const browser=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:false,viewport:{width:1920,height:1080},deviceScaleFactor:1,args:['--start-maximized']});
  try {
   const page=browser.pages()[0]??await browser.newPage();await page.bringToFront();
   const cdp=await browser.newCDPSession(page);await cdp.send('Network.enable');
   const requests=new Map(), cached=new Set();
   cdp.on('Network.requestServedFromCache',({requestId})=>cached.add(requestId));
   cdp.on('Network.responseReceived',({requestId,response})=>requests.set(requestId,{url:response.url,status:response.status,disk:response.fromDiskCache??false}));
   cdp.on('Network.loadingFinished',({requestId,encodedDataLength})=>{if(requests.has(requestId))requests.get(requestId).bytes=encodedDataLength});
   await page.addInitScript(()=>{
    window.__loadingWitness={stages:[],ready:null};
    let status='';
    const observer=new MutationObserver(()=>{
     const label=document.querySelector('#loading-status')?.textContent;
     if(label && label!==status){status=label;window.__loadingWitness.stages.push([performance.now(),label]);}
     if(window.__BIOTA__?.ready && document.querySelector('#loading')?.hidden){
      window.__loadingWitness.ready=performance.now();observer.disconnect();
     }
    });
    observer.observe(document,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['hidden']});
   });
   await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});
   await page.waitForFunction(()=>Number.isFinite(window.__loadingWitness?.ready) || document.querySelector('#unsupported')?.hidden===false,null,{timeout:240000});
   const result=await page.evaluate(()=>{
    const d=window.__BIOTA__?.getDiagnostics(false);
    if(!Number.isFinite(window.__loadingWitness.ready) || !d?.ready || d.backend!=='webgpu' || d.adapter.vendor!=='amd' || d.errors.length || d.assetErrors.length ||
       d.geometryErrors.length || d.quality!=='high' || d.internalResolution.width!==1920 || d.internalResolution.height!==1080 ||
       d.preset!=='V3' || d.weather!=='sunset' || !d.assets.some(a=>a.id.startsWith('city-sample-city-') && a.count>0)) throw Error('Invalid ordinary production navigation');
    return {...window.__loadingWitness,driver:d.adapter,browser:navigator.userAgent,preset:d.preset,weather:d.weather,
     resourcePreparation:performance.getEntriesByType('measure').filter(e=>e.name!=='biota-first-draw'&&e.name.startsWith('biota-')).map(e=>({name:e.name,start:e.startTime,duration:e.duration,detail:e.detail})),
     firstDraw:performance.getEntriesByName('biota-first-draw').map(e=>({start:e.startTime,duration:e.duration,detail:e.detail})),
     navigation:performance.getEntriesByType('navigation').map(e=>({responseStart:e.responseStart,responseEnd:e.responseEnd,domContentLoaded:e.domContentLoadedEventEnd})),
     script:[...document.scripts].map(s=>s.src).find(s=>s.includes('/assets/index-'))};
   });
   const digest=createHash('sha256').update(await (await page.request.get(result.script)).body()).digest('hex');
   if(digest!==expected)throw Error('Production JS changed during loading series');
   const network=[...requests].filter(([,r])=>r.url.startsWith(url.origin)).map(([id,r])=>({...r,servedFromCache:cached.has(id)}));
   const trial={pair:i,condition,bundle:digest,networkBytes:network.reduce((n,r)=>n+(r.bytes??0),0),...result,network};
   trials.push(trial);await writeFile(path.join(dir,condition+'-'+i+'.json'),JSON.stringify(trial,null,2)+'\n');
   console.log(condition,i,result.ready,trial.networkBytes);
  }finally{await browser.close()}
 }
}
const median=c=>trials.filter(r=>r.condition===c).map(r=>r.ready).sort((a,b)=>a-b)[1];
await writeFile(path.join(dir,'loading-summary.json'),JSON.stringify({bundle:expected,systemVideoDrivers:driver,conditions:trials.map(t=>({pair:t.pair,cache:t.condition,readyMs:t.ready,firstDraw:t.firstDraw,networkBytes:t.networkBytes,resourcePreparation:t.resourcePreparation})),cache:'Separate browser process per launch. Fresh profile in each cold run, same profile persisted for paired warm run. OS file and system driver caches retained.',coldMedianMs:median('cold'),warmMedianMs:median('warm'),coldPass:median('cold')<=45000,warmPass:median('warm')<=30000},null,2)+'\n');
