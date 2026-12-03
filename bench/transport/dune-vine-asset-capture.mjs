import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const [origin, destination, survey] = process.argv.slice(2);
const target = new URL('/bench/transport/dune-vine-asset.html', origin);
if (target.hostname !== '127.0.0.1' || !destination) throw new Error('Supply loopback origin and asset results directory');
if (survey) target.searchParams.set('contact', survey);
await mkdir(destination, {recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:false});
try {
  const page = await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());});
  page.on('response',response=>{if(response.status()>=400) errors.push(`${response.status()} ${response.url()}`);});
  await page.goto(target.href,{waitUntil:'domcontentloaded'});
  await page.bringToFront();
  await page.waitForFunction(()=>window.__duneVineAsset,undefined,{timeout:60000});
  const state = await page.evaluate(()=>{
    const a=window.__duneVineAsset;
    return {backend:a.backend,adapter:a.adapter,grassClumps:a.grassClumps};
  });
  if(state.backend!=='webgpu'||state.adapter.vendor!=='amd'||state.adapter.architecture!=='rdna-3'||state.grassClumps<100||errors.length)
    throw new Error('Unexpected component state '+JSON.stringify({state,errors}));
  const frames=[];
  async function capture(name, state) {
    const image = await page.screenshot({path:path.join(destination,`${name}.png`)});
    frames.push({name,...state,sha256:createHash('sha256').update(image).digest('hex')});
    if(errors.length) throw new Error(errors.join('\n'));
  }
  if (survey) {
    for (const light of ['sky','sun']) for (const enabled of [false,true]) {
      await page.evaluate(([on, skyOrSun])=>window.__duneVineAsset.contact(on, skyOrSun),[enabled,light]);
      await capture(`${light}-${enabled ? 'contact' : 'control'}`, {time:42,light,enabled});
    }
  } else {
    for (const time of [42,42.72]) {
      await page.evaluate(t=>window.__duneVineAsset.render(t),time);
      await capture(`wind-${time}`, {time});
    }
  }
  await writeFile(path.join(destination,'asset.json'),JSON.stringify({state,frames,survey,width:1280,height:720},null,2)+'\n');
} finally {await browser.close();}
