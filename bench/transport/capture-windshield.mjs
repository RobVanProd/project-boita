import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installGPUTimestamps} from './world-timestamps.mjs';
const [base,dir,mode]=process.argv.slice(2);
const url=new URL(base);
if(!['localhost','127.0.0.1'].includes(url.hostname)||!dir)throw Error('Use a loopback study build and output directory');
url.search=new URLSearchParams({preset:'V7',quality:'high',weather:'noon',time:'42',freeze:'1',hideUI:'1',transportFixture:'1',windshieldReflections:url.searchParams.get('windshieldReflections')??'near'});
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 page.on('console',e=>{if(e.type()==='error'&&!e.text().includes('net::ERR_')){console.error(e.text().slice(0,500));errors.push(e.text())}});
 await page.addInitScript(installGPUTimestamps);
 await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
 await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:120000});
 if(!await page.evaluate(()=>window.__BIOTA__?.ready))throw Error(await page.locator('#unsupported').innerText());
 const report=await page.evaluate(()=>{window.study=window.__windshieldStudy();const d=window.__BIOTA__.getDiagnostics(false);return {info:window.study.info,adapter:d.adapter,backend:d.backend,weather:d.weather,seed:d.seed,revision:d.commit}});
 if(report.backend!=='webgpu'||/software|swiftshader|llvmpipe/i.test(JSON.stringify(report.adapter)))throw Error('Hardware WebGPU required');
 const asset=await page.locator('script[src]').first().getAttribute('src');report.bundleSha256=createHash('sha256').update(await(await page.request.get(new URL(asset,url).href)).body()).digest('hex');
 console.log(report.info);
 if(mode==='depth'){
  report.depth=await page.evaluate(()=>window.study.depthStudy());
  report.errors=errors;
  await writeFile(dir+'/windshield-depth.json',JSON.stringify(report,null,2));
  if(errors.length)throw Error(errors.join('\n').slice(0,500));
 }else{
 report.rows=[];
 for(const [i,[offset,blocked]] of [[-2.25,false],[0,false],[2.25,false],[0,true]].entries()){
  const row=await page.evaluate(({offset,blocked})=>window.study.pose(offset,blocked,true),{offset,blocked});
  for(const key of ['near','fallback']){await writeFile(dir+'/'+i+'-'+key+'.jpg',Buffer.from(row[key],'base64'));delete row[key]}
  console.log(JSON.stringify(row));report.rows.push(row);
 }
 report.motion=await page.evaluate(()=>window.study.motion());
 report.timing=await page.evaluate(()=>window.study.timing());report.errors=errors;
 await writeFile(dir+'/measurements.json',JSON.stringify(report,null,2));
 if(errors.length)throw Error(errors.join('\n').slice(0,500));
 const [left,mid,right,blocked]=report.rows;
 if(!report.rows.some(r=>!r.blocked&&r.offScreen&&r.groups.all[0]>0))throw Error('Missing offscreen donor witness');
 if(!(left.detectedX>mid.detectedX&&mid.detectedX>right.detectedX))throw Error('Reflection centroid did not track pickup');
 if(!(blocked.groups.all[0]+blocked.groups.all[2]<.25*(mid.groups.all[0]+mid.groups.all[2])))throw Error('Opaque depth did not suppress the donor');
 if(!report.motion.every((r,i,a)=>r.rays>0&&(!i||r.firstFrameCentroidX<a[i-1].firstFrameCentroidX)))throw Error('First-render sweep did not track pickup');
 }
}finally{await browser.close()}
