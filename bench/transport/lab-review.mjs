import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

const [base,root,weather='noon',vehicle='original',...views]=process.argv.slice(2);
if(!root||!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Expected loopback lab URL and output directory');
const dest=path.resolve(root,weather,vehicle);await mkdir(dest,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
 const url=new URL(base);url.searchParams.set('weather',weather);url.searchParams.set('labContext',process.env.BIOTA_LAB_CONTEXT??'street');url.searchParams.set('labVehicle',vehicle);
 await page.goto(url.href);
 await page.waitForFunction(()=>window.__BIOTA_LAB__?.ready || document.querySelector('#unsupported')?.hidden===false || document.body.textContent.includes('Roadside lab failed:'),null,{timeout:180000});
 const result=await page.evaluate(()=>{
   const lab=window.__BIOTA_LAB__;
   if(!lab?.ready)throw Error(document.body.innerText);
   const subjects=lab.subjects;
   const names=['Coastal live oak: wood','Coastal live oak: leaves','Cabbage palm: wood','Cabbage palm: leaves'];
   const census=Object.fromEntries(names.map(n=>[n,subjects.filter(s=>s===n).length]));
   if(Object.values(census).some(v=>v!==1))throw Error('Unexpected trees at station '+JSON.stringify(census));
   if(subjects.filter(s=>s.startsWith('Calibration | reflectance patch')).length!==12)throw Error('Missing digital reflectance targets');
   return {meshes:lab.meshes,triangles:lab.triangles,census,calibrationTargets:subjects.filter(s=>s.startsWith('Calibration |')),subjects:[...new Set(subjects)]};
 });
 for(const view of views.length?views:['overview','pickup','verge','seam','canopy','chart']) {
   await page.getByLabel('Camera',{exact:true}).selectOption(view);
   await page.evaluate(()=>new Promise(resolve=>{let n=24;function next(){if(--n)requestAnimationFrame(next);else resolve();}requestAnimationFrame(next);}));
   await page.locator('nav[aria-label="Roadside laboratory"]').evaluate(e=>e.style.visibility='hidden');
   if(errors.length||await page.locator('#unsupported').isVisible())throw Error(errors.join('\n')||await page.locator('#unsupported').innerText());
   await page.screenshot({path:path.join(dest,view+'.jpg'),quality:92});
   if(view==='seam') {
     await page.evaluate(()=>window.__BIOTA_LAB__.setDeposits(false));
     await page.evaluate(()=>new Promise(resolve=>{let n=32;function next(){if(--n)requestAnimationFrame(next);else resolve();}requestAnimationFrame(next);}));
     if(errors.length||await page.locator('#unsupported').isVisible())throw Error(errors.join('\n')||await page.locator('#unsupported').innerText());
     await page.screenshot({path:path.join(dest,'seam-without-deposits.jpg'),quality:92});
     await page.evaluate(()=>window.__BIOTA_LAB__.setDeposits(true));
   }
   await page.locator('nav[aria-label="Roadside laboratory"]').evaluate(e=>e.style.visibility='visible');
 }
 if(errors.length)throw Error(errors.join('\n').slice(0,2600));
 await writeFile(path.join(dest,'audit.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({weather,vehicle,meshes:result.meshes,triangles:result.triangles,trees:result.census}));
} finally {await browser.close();}
