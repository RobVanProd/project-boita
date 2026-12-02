import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {installGPUTimestamps} from './world-timestamps.mjs';

const [host,out] = process.argv.slice(2);
if(!out||!['localhost','127.0.0.1'].includes(new URL(host).hostname))throw Error('Use the private local preview.');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 // Reverse build order on the second weather. Each case gets a fresh page and
 // three equal settled intervals; keep the initial cut outside the settled pool.
 for(const [weather,variants] of [['noon',['control','transport']],['overcast',['transport','control']]]) {
  for(const variant of variants) {
   const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
   await page.addInitScript(installGPUTimestamps);
   const u=new URL('/lab-leaf-'+variant+'/',host);
   u.search=new URLSearchParams({labCapture:'1',labView:'canopy',labVehicle:'original',transportFixture:'1',quality:'high',hideUI:'1',freeze:'1',time:'42',preset:'V2',weather});
   await page.goto(u.href);
   await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
   const script=await page.locator('script[src]').first().getAttribute('src');
   const bytes=await (await page.request.get(new URL(script,u.href).href)).body();
   const bundle=createHash('sha256').update(bytes).digest('hex');
   const report=await page.evaluate(async weather=>{
    const api=window.__BIOTA_TRANSPORT__;
    if(!api)throw Error('Renderer did not initialize: '+document.querySelector('#unsupported-message')?.textContent);
    api.stopLoop();
    if(api.atmosphere.state.weather!==weather)throw Error('Wrong weather');
    window.__BIOTA__.setTime(42);
    const {group,sourceRoots,audit}=window.__BIOTA_FIXTURE_TOOLS__.buildTransportFixture(api.scene,api.camera,weather,{authoredTangents:true});
    const canvas=api.renderer.domElement;
    if(canvas.width!==1920||canvas.height!==1080)throw Error('Drawing buffer is '+canvas.width+' x '+canvas.height);
    const camera=api.camera.matrixWorld.toArray(),projection=api.camera.projectionMatrix.toArray();
    const leaves=group.children.filter(m=>['broadleaf','fan-palm'].includes(m.material.leafKind));
    if(leaves.length!==2)throw Error('Expected two complete foliage meshes');
    const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
    const geo=[];
    for(const mesh of group.children)for(const key of ['position','normal','uv','color','bend','tangent']){
     const a=mesh.geometry.getAttribute(key);if(a)geo.push(a.array.buffer);
    }
    const geometrySHA256=await digest(await new Blob(geo).arrayBuffer());
    for(const root of sourceRoots)root.visible=false;
    api.scene.add(group);api.trafficReflections?.setDonorSubset(group);api.field.bind(group);
    api.scene.fog=null;api.scene.fogNode=null;api.pipeline.resetHistory();
    const frame=async()=>{await new Promise(requestAnimationFrame);api.pipeline.render();};
    const start=performance.now();
    window.__worldTimes.arm();
    for(let i=0;i<12;i++)await frame();
    const cold=await window.__worldTimes.collect(12);
    const coldWallMs=performance.now()-start;
    for(let i=0;i<52;i++)await frame();
    const settled=[];
    for(let repeat=0;repeat<3;repeat++) {
     window.__worldTimes.arm();
     for(let i=0;i<24;i++)await frame();
     settled.push(await window.__worldTimes.collect(24));
    }
    // Construct a visibility mask from two unlit material-property images. Every
    // changed pixel sees a tested leaf in front of the other real scene geometry.
    await api.captureLinear('albedo');
    const withLeaves=await api.captureLinear('albedo');
    for(const leaf of leaves)leaf.visible=false;
    const without=await api.captureLinear('albedo');
    for(const leaf of leaves)leaf.visible=true;
    if(withLeaves.width!==1920||without.width!==1920||withLeaves.height!==1080||without.height!==1080)throw Error('Wrong visibility-mask raster');
    const mask=new Uint8Array(1920*1080);let leafPixels=0;
    for(let i=0;i<mask.length;i++){
     const j=4*i;
     if(withLeaves.data[j]!==without.data[j]||withLeaves.data[j+1]!==without.data[j+1]||withLeaves.data[j+2]!==without.data[j+2]){mask[i]=1;leafPixels++;}
    }
    if(leafPixels<10000)throw Error('Projected foliage did not cover the canopy camera');
    return {width:1920,height:1080,weather,view:'canopy',camera,projection,geometrySHA256,
      totalTriangles:audit.selected.reduce((n,m)=>n+m.triangles,0),
      leafPixels,leafMaskSHA256:await digest(mask.buffer),coldWallMs,cold,settled};
   },weather);
   if(errors.length)throw Error(errors.join('\n').slice(0,1500));
   report.bundleSHA256=bundle;
   await writeFile(path.join(out,weather+'-'+variant+'.json'),JSON.stringify(report,null,2));
   console.log(weather,variant,report.leafPixels,report.leafMaskSHA256);
   await page.close();
  }
 }
} finally {await browser.close();}
