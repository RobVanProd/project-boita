import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';

const [origin,directory,expectedBundle,...selection]=process.argv.slice(2);
const output=directory ?? 'bench/results/yard-wet-audit';
const digest=data=>createHash('sha256').update(data).digest('hex');
const exactPoses=JSON.parse(await readFile(new URL('./yard-poses.json',import.meta.url),'utf8'));
const poses=[{id:'V1-wet',weather:'wet',preset:'V1'},...exactPoses].filter(p=>!selection.length || selection.includes(p.id));
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});
const receipt={origin,bundle:null,stride:4,poses:{}};
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push(r.url()+' '+r.status());});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const url=new URL(origin);
  url.search=new URLSearchParams({transportFixture:'1',preset:'V1',weather:'wet',freeze:'1',time:'42',quality:'high',hideUI:'1'});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.bringToFront();
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
  if(!await page.evaluate(()=>window.__BIOTA__?.ready))throw Error(JSON.stringify(errors));
  const script=await page.locator('script[src]').first().getAttribute('src');
  receipt.bundle=digest(await (await page.request.get(new URL(script,url).href)).body());
  if(receipt.bundle!==expectedBundle)throw Error('Unexpected bundle '+receipt.bundle);
  await page.locator('#show-ui').evaluate(el=>{el.style.visibility='hidden'});
  for(const pose of poses){
    const state=await page.evaluate(async pose=>{
      const a=window.__BIOTA__,t=window.__BIOTA_TRANSPORT__;
      await t.setWeather(pose.weather);
      a.setTime(42);
      a.freeze(true);
      a.setPreset(pose.preset??'V1');
      if(!pose.preset){
        const {camera,controls}=t;
        controls.minPolarAngle=0;controls.maxPolarAngle=Math.PI;controls.minDistance=0;controls.maxDistance=Infinity;
        camera.position.fromArray(pose.eye);controls.target.fromArray(pose.target);camera.lookAt(controls.target);
        camera.fov=pose.fov;camera.near=pose.near;camera.far=pose.far;camera.updateProjectionMatrix();controls.update();
      }
      const material=(()=>{let result;t.scene.traverse(o=>{
        if(o.material?.name==='service-yard-aerial-asphalt')result=o.material;
      });return result;})();
      if(!material)throw Error('Yard surface unavailable');
      const audit=material.userData.yardAudit;
      window.setYardAudit=(wetness,film,fog)=>{
        if(audit){audit.wetness.value=wetness;audit.film.value=film;}
        else if(wetness!==1||film!==1)throw Error('Requested study control in production');
        t.scene.fog=fog?window.yardFog.fog:null;
        t.scene.fogNode=fog?window.yardFog.node:null;
        t.pipeline.resetHistory();
      };
      window.yardFog={fog:t.scene.fog,node:t.scene.fogNode};
      return {camera:t.camera.matrixWorld.toArray(),projection:t.camera.projectionMatrix.toArray(),
        sun:t.atmosphere.state.sunDirection.toArray(),exposure:t.renderer.toneMappingExposure,
        wetness:t.atmosphere.state.wetness,diagnostics:a.getDiagnostics(false),audit:Boolean(audit)};
    },pose);
    const {diagnostics:d}=state;
    if(d.backend!=='webgpu'||d.adapter.architecture!=='rdna-3'||d.internalResolution.width!==1920||
      d.internalResolution.height!==1080||d.weather!==pose.weather||d.errors.length||d.assetErrors.length||d.geometryErrors.length||
      !d.assets.some(a=>a.id==='city-sample-city-04'&&a.count>0))throw Error(JSON.stringify(d));
    const controls=state.audit&&pose.weather==='wet'?
      [['stock',1,1,true],['no-fog',1,1,false],['dry-yard',0,1,true],['absorption',1,0,true],['half-film',1,.5,true]]:
      [['stock',1,1,true]];
    receipt.poses[pose.id]={...state,captures:{}};
    for(const [name,wetness,film,fog] of controls){
      await page.evaluate(args=>window.setYardAudit(...args),[wetness,film,fog]);
      await page.evaluate(async()=>{for(let f=0;f<30;f++)await new Promise(requestAnimationFrame)});
      const label=pose.id+'-'+name;
      const image=await page.screenshot({path:join(output,label+'.png')});
      const info={image:digest(image),buffers:{}};
      const channels=name==='stock'?['position','albedo','roughness','normals','direct','indirect','reflections','beauty-opaque']:
        name==='no-fog'?[]:['albedo','roughness','direct','indirect','reflections','beauty-opaque'];
      for(const channel of channels){
        const base64=await page.evaluate(async ({channel,stride})=>{
          const t=window.__BIOTA_TRANSPORT__;
          await new Promise(requestAnimationFrame);
          const {width,height,data}=await t.captureLinear(channel);
          const compact=new Float32Array(Math.ceil(width/stride)*Math.ceil(height/stride)*4);
          let index=0;
          for(let y=0;y<height;y+=stride)for(let x=0;x<width;x+=stride){
            const start=(y*width+x)*4;
            compact.set(data.subarray(start,start+4),index);
            index+=4;
          }
          const bytes=new Uint8Array(compact.buffer);
          let chars='';
          for(let i=0;i<bytes.length;i+=16384)chars+=String.fromCharCode(...bytes.subarray(i,i+16384));
          return btoa(chars);
        },{channel,stride:receipt.stride});
        const packed=gzipSync(Buffer.from(base64,'base64'));
        const filename=label+'-'+channel+'.f32.gz';
        await writeFile(join(output,filename),packed);info.buffers[filename]=digest(packed);
      }
      receipt.poses[pose.id].captures[name]=info;
      await writeFile(join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
      console.log('Captured',label);
    }
    await page.evaluate(()=>window.setYardAudit(1,1,true));
  }
  if(errors.length)throw Error(errors.join('\n'));
} finally {await browser.close();}
