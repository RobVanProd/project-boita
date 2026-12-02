/** Isolate the visible rectangular wake boundary against its own underlying water.
 * Only the foam changes, in the fixed V4 scene. Keep the unclipped pre/post buffers. */
import { chromium } from 'playwright';
import { mkdir,writeFile } from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const [base,out,sha]=process.argv.slice(2);
const url=new URL(base);
if(!['localhost','127.0.0.1'].includes(url.hostname)||!out||!/^[a-f0-9]{64}$/.test(sha))throw Error('Expected local release and SHA-256');
url.search=new URLSearchParams({preset:'V4',weather:'noon',quality:'high',time:'42',freeze:'1',hideUI:'1',transportFixture:'1'});
const roi={x:1200,y:395,w:720,h:355};
await mkdir(out,{recursive:true});const browser=await chromium.launch({channel:'chrome',headless:false});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
 await page.waitForFunction(()=>window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden===false,null,{timeout:200000});
 if(!await page.evaluate(()=>window.__BIOTA__?.ready))throw Error(errors.join('\n'));
 const src=await page.locator('script[src]').first().getAttribute('src');
 if(createHash('sha256').update(await(await page.request.get(new URL(src,url).href)).body()).digest('hex')!==sha)throw Error('Unexpected release');
 await page.evaluate(async()=>{
   const app=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__,r=t.renderer,p=t.pipeline;
   const d=app.getDiagnostics(false);if(d.backend!=='webgpu'||d.adapter.architecture!=='rdna-3'||d.internalResolution.width!==1920)throw Error('Native WebGPU required');
   const meshes=[-1,0,1].map(i=>t.scene.getObjectByName('World-space wake '+i)),mat=meshes[0].material;
   const draw=r.getAnimationLoop(),start=performance.now();await r.setAnimationLoop(null);
   const opacity=mat.opacityNode,baseColor=mat.colorNode,lit=p.screenLight,update=lit.updateBefore;
   let phase=0;lit.updateBefore=function(f){const same=Object.create(f);same.frameId=phase;return update.call(this,same)};
   window.__probeWake=async variant=>{
    meshes.forEach(m=>m.visible=variant!=='hidden');
    mat.opacityNode=variant==='zero'?opacity.mul(0):opacity;
    mat.colorNode=baseColor;mat.needsUpdate=true;p.resetHistory();p.temporal._jitterIndex=0;phase=0;
    for(let i=0;i<32;i++){await new Promise(requestAnimationFrame);draw(start+i*1000/30);phase++}
   };
 });
 const report={sha,url:url.href,roi};
 for(const variant of ['hidden','zero','authored']){
   await page.evaluate(v=>window.__probeWake(v),variant);
   const buffers=await page.evaluate(async roi=>{
     const t=window.__BIOTA_TRANSPORT__,r=t.renderer,p=t.pipeline;
     const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
     const result={};
     for(const [key,target,id] of [['scene',p.scenePass.renderTarget,0],['lit',p.litTarget.renderTarget,0],
       ['resolved',p.temporal._resolveRenderTarget,0],
       ...['transport','normal','velocity'].map(name=>[name,p.scenePass.renderTarget,p.scenePass.renderTarget.textures.findIndex(t=>t.name===name)])]){
       const raw=await r.readRenderTargetPixelsAsync(target,roi.x,roi.y,roi.w,roi.h,id);result[key]=b64(new Uint8Array(raw.buffer,raw.byteOffset,raw.byteLength));
     }
     return result;
   },roi);
   for(const [key,value] of Object.entries(buffers))await writeFile(path.join(out,variant+'-'+key+'.f16'),Buffer.from(value,'base64'));
   await page.screenshot({path:path.join(out,variant+'.png')});console.log(variant);
 }
 if(errors.length)throw Error(errors.join('\n'));
 await writeFile(path.join(out,'registration.json'),JSON.stringify(report,null,2));
}finally{await browser.close()}
