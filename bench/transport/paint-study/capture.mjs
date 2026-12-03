/** Capture the native chase and two independently lit holdouts from one clean local app. */
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync, gunzipSync} from 'node:zlib';
import path from 'node:path';
const [base, out, expected, source, fixturePath]=process.argv.slice(2);
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname)||!/^[0-9a-f]{64}$/.test(expected))throw Error('Supply local production URL, new folder, bundle, source commit and fixture.');
await mkdir(out,{recursive:true});const bytes=await readFile(fixturePath);const fixture=JSON.parse((fixturePath.endsWith('.gz')?gunzipSync(bytes):bytes).toString('utf8'));
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1}); const errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto(base+'/?preset=V0&time=42&freeze=1&quality=high&hideUI=1&transportFixture=1&weather=night');
 await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
 const link=await page.locator('script[src]').first().getAttribute('src');
 const hash=createHash('sha256').update(await(await page.request.get(new URL(link,base).href)).body()).digest('hex');
 if(hash!==expected)throw Error('Wrong served module '+hash);
 const init=await page.evaluate(async f=>{
  const app=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__;
  await t.stopLoop();app.setPreset('V0');app.setTime(42);app.freeze(true);
  const camera=t.camera, scene=t.scene;const spots=[];let paint=null;scene.traverseVisible(o=>{
   if(o.isSpotLight)spots.push(o);
   for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m?.name==='carconcept-Paint 1 Carmine')paint=m;
  });
  const active=spots.find(o=>o.name==='vehicle-low-beam'&&o.position.distanceTo(camera.position.clone().fromArray(f.follower.p))<.001);
  if(!paint||!active||Math.abs(active.intensity-f.follower.cd)>.01)throw Error('Source lamp or named paint missing');
  window.__paintTest={t,app,spots,active,paint,f,read:async(label,xy)=>{
    const {width,data}=await t.captureLinear(label);const b=new Float32Array(4*xy.length);
    xy.forEach(([x,y],i)=>b.set(data.subarray(4*(y*width+x),4*(y*width+x)+4),i*4));
    const u=new Uint8Array(b.buffer);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s);
  }};
  const d=app.getDiagnostics(false);return {commit:d.commit,dirty:d.sourceDirty,adapter:d.adapter,quality:d.quality,internalResolution:d.internalResolution,fleet:d.assets.filter(a=>a.id.startsWith('city-sample-city-')),paint:{color:paint.color.toArray(),roughness:paint.roughness,clearcoat:paint.clearcoat,coatRoughness:paint.clearcoatRoughness,metalness:paint.metalness},lens:active.position.toArray(),errors:[...d.errors,...d.geometryErrors,...d.assetErrors]};
 },fixture);
 if(init.commit!==source||init.dirty!==false||init.adapter.architecture!=='rdna-3'||init.internalResolution.width!==1920||init.quality!=='high'||init.errors.length||init.fleet.reduce((n,v)=>n+v.count,0)!==10)throw Error('Invalid normal production asset or hardware state');
 const cases=[];
 for(const [name,weather,quarter] of [['night','night',false],['noon','noon',false],['overcast-quarter','overcast',true]]){
  const state=await page.evaluate(async({weather,quarter})=>{
   const {t,app,f,spots}=window.__paintTest;await t.setWeather(weather);app.setTime(42);const c=t.camera;
   c.matrix.fromArray(f.camera);c.matrix.decompose(c.position,c.quaternion,c.scale);c.updateMatrixWorld(true);
   c.projectionMatrix.fromArray(f.lens);c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
   if(quarter){c.position.x-=3.2;c.position.y+=.65;c.position.z-=.85;c.lookAt(c.position.clone().fromArray(f.center));c.updateMatrixWorld(true);}
   const points=quarter?f.world.map(v=>{const a=c.position.clone().fromArray(v).project(c);return [Math.floor((a.x+1)*960),Math.floor((1-a.y)*540)];}):f.pixels;
   const xy=[...points,...(quarter?[]:f.roadPixels)];
   if(xy.some(([x,y])=>x<0||x>=1920||y<0||y>=1080))throw Error('Outside registered camera');
   window.__paintTest.xy=xy;t.pipeline.resetHistory();
   for(let i=0;i<48;i++){await new Promise(requestAnimationFrame);t.pipeline.render();}
   const d=app.getDiagnostics(false);return {camera:c.matrixWorld.toArray(),lens:c.projectionMatrix.toArray(),time:d.time,weather:d.weather,exposure:t.renderer.toneMappingExposure,xy,paintCount:points.length,spots:spots.map(s=>[s.name,s.intensity,s.position.toArray(),s.target.position.toArray()])};
  },{weather,quarter});
  if(state.weather!==weather||Math.abs(state.time-42)>1e-8)throw Error('Wrong weather or clock');
  await page.locator('#world').screenshot({path:path.join(out,name+'.png')});
  const save=async(label,view)=>{const enc=await page.evaluate(async v=>{const q=window.__paintTest;return q.read(v,q.xy)},view);await writeFile(path.join(out,name+'-'+label+'.f32.gz'),gzipSync(Buffer.from(enc,'base64')));};
  for(const ch of ['albedo','normals','roughness','direct','reflections','beauty-opaque'])await save(ch,ch);
  if(weather==='night'){
    const power=await page.evaluate(()=>{const s=window.__paintTest.active;const p=s.intensity;s.intensity=0;return p;});
    try{await save('no-follower','direct');}finally{await page.evaluate(p=>window.__paintTest.active.intensity=p,power);}
  }
  cases.push({name,...state});console.log(name,'captured',state.paintCount,'paint samples');
 }
 if(errors.length)throw Error(errors.join('\n'));
 await writeFile(path.join(out,'capture.json'),JSON.stringify({bundle:hash,source,initial:init,cases,errors}));
}finally{await browser.close()}
