/** Exercise both native velocity textures through a real resize and quality round trip. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const [base,expected,out,...modes]=process.argv.slice(2);
if(modes.some(v=>!['--baseline','--in-process'].includes(v)))throw Error('Unknown attachment control');
const baseline=modes.includes('--baseline'),inProcess=modes.includes('--in-process');
const url=new URL(base);
if (!['localhost','127.0.0.1'].includes(url.hostname)||!out) throw Error('Expected local preview, bundle SHA and output file');
url.search=new URLSearchParams({quality:'high',preset:'V0',weather:'night',time:'42',freeze:'1',transportFixture:'1'});
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:900,height:510},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:180000});
  const src=await page.locator('script[type=module][src]').first().getAttribute('src');
  const bundle=createHash('sha256').update(await(await page.request.get(new URL(src,url).href)).body()).digest('hex');
  if(bundle!==expected)throw Error('Unexpected bundle '+bundle);
  await page.evaluate(async()=>{await window.__BIOTA_TRANSPORT__.renderer.setAnimationLoop(null)});
  const rows=[]; let activeProfile="high";
  for(const [width,height,profile] of [[900,510,'high'],[1280,720,'high'],[641,361,'high'],[641,361,'inspection'],[900,510,'high']]){
    await page.setViewportSize({width,height});
    if(activeProfile!==profile&&!inProcess){
      if (!await page.locator('#quality').isVisible()) await page.locator('#settings-button').click();
      await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator('#quality').selectOption(profile)]);
      await page.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:180000});
      await page.evaluate(async()=>{await window.__BIOTA_TRANSPORT__.renderer.setAnimationLoop(null)});
      activeProfile=profile;
    }
    rows.push(await page.evaluate(async({width,height,profile,baseline,inProcess})=>{
      const {pipeline:p,renderer:r}=window.__BIOTA_TRANSPORT__,d=r.backend.device;
      if(!d||window.__BIOTA__.getDiagnostics(false).backend!=='webgpu')throw Error('Native WebGPU required');
      d.pushErrorScope('validation');
      if(inProcess)p.setQuality(profile);
      else if(window.__BIOTA__.getDiagnostics(false).quality!==profile)throw Error('Wrong production profile');
      p.resetHistory();
      const frames=[];
      for(let i=0;i<6;i++){
        await new Promise(requestAnimationFrame);p.render();
        const t=p.scenePass.renderTarget;
        if(t.width!==width||t.height!==height)throw Error('Incorrect render target dimensions');
        if(profile==='high'&&!baseline){
          const current=p.scenePass.getTexture('velocity'),previous=p.scenePass.getPreviousTexture('velocity');
          const gpuCurrent=r.backend.get(current).texture,gpuPrevious=r.backend.get(previous).texture;
          if(i>=2 && [gpuCurrent,gpuPrevious].some(x=>!x||x.width!==width||x.height!==height))throw Error('Stale velocity allocation at '+width+'x'+height);
          if(i>0&&frames[i-1].current!==previous.id)throw Error('History failed to advance on consecutive draws');
          frames.push({current:current.id,previous:previous.id,width:gpuCurrent?.width,height:gpuCurrent?.height,format:gpuCurrent?.format});
        }else if(profile!=='high'&&p.temporal)throw Error('The inspection profile retained temporal resources');
      }
      await d.queue.onSubmittedWorkDone();
      const error=await d.popErrorScope();if(error)throw Error(profile+' '+width+'x'+height+' '+error.message);
      return {width,height,profile,frames};
    },{width,height,profile,baseline,inProcess}));
    await writeFile(out,JSON.stringify({bundle,baseline,inProcess,rows},null,2)+'\n');
    console.log(profile,width,height,'validated');
  }
  if(errors.length)throw Error(errors.join('\n'));
  await writeFile(out,JSON.stringify({bundle,baseline,inProcess,rows},null,2)+'\n');
} finally {await browser.close()}
