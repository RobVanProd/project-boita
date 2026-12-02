import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const [base,out]=process.argv.slice(2);
if(!base||!out||!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Provide a local preview and output directory.');
const browser=await chromium.launch({channel:'chrome'});
try{
  const runs=[];
  for(const inspect of [false,true]){
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const url=new URL(base);
    url.search=new URLSearchParams({quality:'high',preset:'V2',freeze:'1',time:'42',weather:'wet',...(inspect?{transportFixture:'1'}:{})});
    const files=[];
    page.on('response',r=>{
      const name=new URL(r.url()).pathname;
      if(name.includes('/assets/vehicles/city-sample/'))files.push(r.body().then(bytes=>({name,status:r.status(),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})));
    });
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:180000});
    const cases=[];
    for(const preset of ['V2','V1','V4','V7','V2']){
      const row=await page.evaluate(async preset=>{
        const app=window.__BIOTA__;app.setPreset(preset);app.setTime(42);
        for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
        const d=app.getDiagnostics(false);if(d.errors.length||d.backend!=='webgpu')throw Error(JSON.stringify(d.errors));
        return {preset:d.preset,detail:d.fleetDetail,adapter:d.adapter,commit:d.commit};
      },preset);
      cases.push(row);
    }
    const assets=(await Promise.all(files)).sort((l,r)=>l.name.localeCompare(r.name));
    runs.push({mode:inspect?'fixture':'ordinary',assets,cases});
    await page.close();
  }
  assert.deepEqual(runs[0].assets,runs[1].assets);assert.deepEqual(runs[0].cases,runs[1].cases);
  const close=runs[0].assets.find(a=>a.name.endsWith('/city-04-close.glb'));
  if(close){
    const variants=new Set(runs[0].cases.flatMap(c=>c.detail.flatMap(v=>v.panels.map(p=>p.variant))));
    assert.deepEqual([...variants].sort(),['close','standard']);
    const lead=runs[0].cases.map(c=>c.detail.find(v=>v.slot===0)?.panels[0].variant);
    assert.ok(lead.includes('standard') && lead[0]==='close' && lead.at(-1)==='close','Lead pickup must switch detail on the distant cut and restore it on return');
  }
  await mkdir(out,{recursive:true});await writeFile(path.join(out,'fleet-parity.json'),JSON.stringify(runs,null,2)+'\n');
  console.log('Matched ordinary and fixture mode',runs[0].assets.length,'assets,',runs[0].cases.length,'camera cuts.');
}finally{await browser.close()}
