import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';

const [base,out,scope='all']=process.argv.slice(2);
if(!base||!out)throw Error('Usage: node bench/transport/capture-automotive.mjs LOOPBACK_URL OUTPUT');
const u=new URL(base);if(u.pathname==='/')u.pathname='/lab-vehicle-optics/';
if(!['127.0.0.1','localhost'].includes(u.hostname))throw Error('Local native fixture required');
u.search=new URLSearchParams({transportFixture:'1',quality:'high',preset:'V7',weather:'noon',time:'42',freeze:'1',hideUI:'1'});
const browser=await chromium.launch({channel:'chrome',headless:true});
await mkdir(out,{recursive:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('page:',e.message)});page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_')){errors.push(m.text());console.error('browser:',m.text().slice(0,350))}});
 await page.goto(u.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#unsupported')?.hidden===false||(window.__BIOTA__?.ready&&typeof window.__vehicleOptics==='function'),null,{timeout:90000});
 if(!await page.evaluate(()=>window.__BIOTA__?.ready))throw Error(await page.locator('#unsupported').innerText());
 const diagnostic=await page.evaluate(()=>{window.autoStudy=window.__vehicleOptics();const d=window.__BIOTA__.getDiagnostics(false);return {backend:d.backend,adapter:d.adapter,seed:d.seed,weather:d.weather,commit:d.commit}});
 const source=await page.locator('script[src]').first().getAttribute('src');
 const response=await page.request.get(new URL(source,u).href);
 if(!response.ok())throw Error('Missing optical study module');
 diagnostic.bundle=createHash('sha256').update(await response.body()).digest('hex');
 if(diagnostic.backend!=='webgpu'||/software|swiftshader|llvmpipe/i.test(JSON.stringify(diagnostic)))throw Error('Hardware WebGPU required');
 const audit=await page.evaluate(()=>window.autoStudy.colorAudit());await writeFile(path.join(out,'color.json'),JSON.stringify(audit,null,2));
 const rows=[];
 for(const angle of [8,45,70]){console.log('Measuring pane at',angle);
  const {data,images}=await page.evaluate(({angle,site})=>window.autoStudy.glass(angle,site),{angle,site:scope==='site'});
  for(const [key,b64] of Object.entries(images))await writeFile(path.join(out,'pane-'+angle+'-'+key+'.jpg'),Buffer.from(b64,'base64'));
  rows.push(data);
 }
 await writeFile(path.join(out,'pane.json'),JSON.stringify({diagnostic,rows},null,2));
 if(scope==='all'){
 const info=await page.evaluate(async()=>{window.paintStudy=await window.autoStudy.paint();return window.paintStudy.info});
 await writeFile(path.join(out,'paint.json'),JSON.stringify(info,null,2));
 const enc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','24','-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',path.join(out,'paint-strips.mp4')],{stdio:['pipe','ignore','inherit']});
 const done=once(enc,'close');
 try{
 for(let i=0;i<72;i++){
  const img=Buffer.from(await page.evaluate(deg=>window.paintStudy.pose(deg),-32+64*i/71),'base64');
  if([0,35,71].includes(i))await writeFile(path.join(out,'paint-'+i+'.jpg'),img);
  if(!enc.stdin.write(img))await once(enc.stdin,'drain');
 }
 enc.stdin.end();if((await done)[0])throw Error('ffmpeg failed');
 }finally{if(!enc.stdin.writableEnded)enc.kill()}
 }
 if(errors.length)throw Error(errors.join('\n'));
 console.log('Native optical controls',rows.map(d=>[d.actualMeanAngle,d.independentPolarizationsF,d.measuredF]));
}finally{await browser.close()}
