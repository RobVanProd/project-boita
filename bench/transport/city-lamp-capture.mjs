/** Native production beauty and linear lamp emission of the same vehicle at matched transforms. */
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import path from 'node:path';

const [origin,out,expected]=process.argv.slice(2);
const url=new URL(origin);
if(!['localhost','127.0.0.1'].includes(url.hostname)||!out||!expected)throw Error('Expected local URL, output directory and runtime SHA-256');
url.search=new URLSearchParams({preset:'V0',time:'42',freeze:'1',quality:'high',hideUI:'1',transportFixture:'1',weather:'night'});
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
  const src=await page.locator('script[src]').first().getAttribute('src');
  const bundle=createHash('sha256').update(await(await page.request.get(new URL(src,url).href)).body()).digest('hex');
  if(bundle!==expected)throw Error('Unexpected runtime '+bundle);
  await page.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:180000});
  const info=await page.evaluate(async()=>{
    const a=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__;
    await t.stopLoop();a.setTime(42);a.freeze(true);a.setPreset('V0');
    const d=a.getDiagnostics(false);
    if(!document.hasFocus()||d.backend!=='webgpu'||d.adapter.architecture!=='rdna-3'||d.outputResolution.width!==1920)throw Error('Focused native 1080p required');
    const vans=[];t.scene.updateMatrixWorld(true);t.scene.traverseVisible(o=>{if(o.userData.cityVehicleId==='city-01')vans.push(o)});
    const eye=t.camera.position;
    vans.sort((a,b)=>a.getWorldPosition(eye.clone()).distanceToSquared(eye)-b.getWorldPosition(eye.clone()).distanceToSquared(eye));
    if(!vans.length)throw Error('Private City van unavailable');
    window.__lampVan=vans[0];
    return {adapter:d.adapter,profile:d.quality,vehicle:vans[0].userData,vanWorld:vans[0].matrixWorld.toArray()};
  });
  const shots=[];
  for(const [pose,weather] of [['street','night'],['front','night'],['rear','night'],['front','noon']]){
    const {png,data,...state}=await page.evaluate(async({pose,weather})=>{
      const a=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__,p=t.pipeline,c=t.camera,van=window.__lampVan;
      await t.setWeather(weather);a.setTime(42);
      if(pose!=='street'){
        const sign=pose==='front'?1:-1;
        const toWorld=(x,y,z)=>c.position.clone().set(x,y,z).applyMatrix4(van.matrixWorld);
        c.position.copy(toWorld(1.45,1.4,sign*6.7));c.fov=36;c.updateProjectionMatrix();
        c.lookAt(toWorld(0,.95,sign*1.8));c.updateMatrixWorld(true);
      }
      p.resetHistory();p.temporal._jitterIndex=0;
      for(let i=0;i<18;i++){await new Promise(requestAnimationFrame);p.render();}
      const png=t.renderer.domElement.toDataURL().split(',')[1],camera=c.matrixWorld.toArray(),lens=c.projectionMatrix.toArray();
      const beam=[];t.scene.traverseVisible(o=>{if(o.isSpotLight)beam.push({name:o.name,cd:o.intensity,p:o.position.toArray(),target:o.target.position.toArray()})});
      const result=await t.captureLinear('emission');
      const small=new Float16Array(result.width*result.height*3/4);
      let i=0;
      for(let y=0;y<result.height;y+=2)for(let x=0;x<result.width;x+=2){
        const n=(y*result.width+x)*4;
        for(let ch=0;ch<3;ch++)small[i++]=result.data[n+ch];
      }
      const bytes=new Uint8Array(small.buffer);let base='';
      for(let n=0;n<bytes.length;n+=8192)base+=String.fromCharCode(...bytes.subarray(n,n+8192));
      return {pose,weather,camera,lens,beam,width:result.width/2,height:result.height/2,png,data:btoa(base)};
    },{pose,weather});
    const name=pose+'-'+weather;await writeFile(path.join(out,name+'.png'),Buffer.from(png,'base64'));
    await writeFile(path.join(out,name+'.f16.gz'),gzipSync(Buffer.from(data,'base64')));
    shots.push(state);await writeFile(path.join(out,'capture.json'),JSON.stringify({bundle,info,shots,errors},null,2)+'\n');
    if(errors.length)throw Error(errors.join('\n'));
  }
}finally{await browser.close();}
