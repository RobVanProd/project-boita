import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';

// Run against a production preview. The private diagnostics API is restricted to localhost.
const [base='http://127.0.0.1:4173',report='bench/results/transport-normal-audit.json']=process.argv.slice(2);
const browser=await chromium.launch({channel:'chrome',headless:true});
const results=[],errors=[];
try{
  const page=await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:1});
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  const url=new URL(base);url.search=new URLSearchParams({quality:'inspection',preset:'V2',weather:'noon',time:'42',freeze:'1',hideUI:'1',transportFixture:'1'}).toString();
  await page.goto(url.href);
  await page.waitForFunction(()=>window.__BIOTA__?.ready||!document.querySelector('#unsupported').hidden,null,{timeout:150000});
  if(!await page.evaluate(()=>window.__BIOTA__?.ready))throw Error(await page.locator('#unsupported-message').innerText());
  for(const [preset,weather] of [['V2','noon'],['V1','wet']]){
    const captures=await page.evaluate(async({preset,weather})=>{
      const tools=window.__BIOTA_TRANSPORT__;tools.stopLoop();
      window.__BIOTA__.setPreset(preset);await tools.setWeather(weather);window.__BIOTA__.setTime(42);
      tools.camera.updateMatrixWorld(true);
      const summaries={};
      for(const view of ['normals','indirect','visibility']){
        const image=await tools.captureLinear(view),pixels=image.data;
        let covered=0,invalid=0;const first=[];
        for(let i=0;i<pixels.length;i+=4){
          if(pixels[i+3]<=.9)continue;
          covered++;
          if([pixels[i],pixels[i+1],pixels[i+2]].every(Number.isFinite))continue;
          invalid++;
          if(first.length<10)first.push([i/4%image.width,Math.floor(i/4/image.width)]);
        }
        const vanPoints=preset==='V2'?[[289,145],[287,146],[288,146],[261,153]]:[[229,115]];
        const originalVanRays=vanPoints.map(([x,y])=>{
          const i=4*(x+y*image.width);return {x,y,rgba:Array.from(pixels.slice(i,i+4))};
        });
        summaries[view]={covered,invalid,first,originalVanRays};
      }
      return summaries;
    },{preset,weather});
    results.push({preset,weather,captures});
  }
  await writeFile(report,JSON.stringify({results,errors},null,2)+'\n');
  for(const {preset,captures} of results)for(const [name,data] of Object.entries(captures)){
    if(data.covered<10000||data.invalid)throw Error(`${preset} ${name} has ${data.invalid} invalid among ${data.covered} covered pixels`);
    for(const {x,y,rgba} of data.originalVanRays){
      if(rgba[3]<.99||!rgba.every(Number.isFinite))throw Error(`Unresolved van sample: ${preset} ${name} (${x},${y})`);
      if(name==='normals'&&Math.abs(Math.hypot(...rgba.slice(0,3))-1)>.003)throw Error(`Non-unit van normal at (${x},${y})`);
    }
  }
  if(errors.length)throw Error(errors[0]);
  console.log(`Both camera/weather cases passed. Details written to ${report}.`);
}finally{await browser.close();}
