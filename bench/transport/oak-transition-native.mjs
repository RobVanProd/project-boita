/** Private scheduled control on the full registered street. One invocation opens one browser lane. */
import { chromium } from 'playwright';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { installGPUTimestamps } from './world-timestamps.mjs';
const [host,folder,output,weather,mode] = process.argv.slice(2);
if(!output || !['noon','overcast'].includes(weather) || !['bare','attached','missing','cost-bare','cost-attached','gpu-bare','gpu-attached'].includes(mode))throw Error('Expected HOST BANK OUTPUT WEATHER MODE');
if(!['127.0.0.1','localhost'].includes(new URL(host).hostname))throw Error('Local controlled build only');
const cost=/^(cost|gpu)-/.test(mode),query=mode.startsWith('gpu-');
const historyOnly=process.env.BIOTA_OAK_HISTORY==='1';
const manifest=JSON.parse(await readFile(path.join(folder,'manifest.json'),'utf8'));
if(manifest.weather!==weather)throw Error('Bank and weather mismatch');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:!cost});
try{
  const page=await browser.newPage({viewport:cost?{width:1920,height:1080}:{width:320,height:180},deviceScaleFactor:1});
  if(query)await page.addInitScript(installGPUTimestamps);
  const errors=[], files=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',entry=>{if(entry.type()==='error')errors.push(entry.text());});
  await page.route('**/street-atlas/**',async route=>{
    const name=path.posix.basename(new URL(route.request().url()).pathname);
    if(!['manifest.json','uv.f32.gz','sky.rgb9e5.gz','bounce.rgb9e5.gz','solar.rgb9e5.gz','solar-energy.r16f.gz'].includes(name))throw Error(name);
    files.push(name);
    if(mode==='missing' && name==='solar-energy.r16f.gz')return route.fulfill({status:200,body:Buffer.from([0,0])});
    return route.fulfill({body:await readFile(path.join(folder,name)),contentType:name.endsWith('json')?'application/json':'application/octet-stream'});
  });
  await page.exposeFunction('saveOakStage',async(name,bytes)=>{
    if(!/^[a-z0-9.-]+$/.test(name))throw Error('Invalid sensor name');
    await writeFile(path.join(output,name+'.f32'),Buffer.from(bytes,'base64'));
  });
  const u=new URL(host);
  u.search=new URLSearchParams({transportFixture:'1',oakStreet:'1',quality:'high',hideUI:'1',freeze:'1',time:'42',preset:'V2',weather});
  await page.goto(u.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
  const js=await page.locator('script[src]').first().getAttribute('src');
  const bundle=createHash('sha256').update(await (await page.request.get(new URL(js,u).href)).body()).digest('hex');
  const data=await page.evaluate(async({weather,mode,cost,query,geometry,historyOnly})=>{
    const app=window.__BIOTA__,api=window.__BIOTA_TRANSPORT__,site=await window.__OAK_OPEN__();
    const diagnostic=app.getDiagnostics(false);
    if(diagnostic.backend!=='webgpu' || !diagnostic.adapter.vendor || /software|swiftshader|llvmpipe/i.test(JSON.stringify(diagnostic.adapter)))throw Error('Native WebGPU required');
    const light=weather==='noon'?'front':'overcast';
    const frame=async()=>{await new Promise(requestAnimationFrame);api.pipeline.render();};
    site.setCamera(light,'mid');
    const wood=api.scene.getObjectByName('Coastal vegetation').children.find(o=>o.name==='Coastal live oak: wood' && o.count===1 && o.geometry.userData.scaffoldTriangles);
    if(!wood)throw Error('Missing production station wood');
    const originalGeometry=wood.geometry, originalMaterial=wood.material, originalSetup=wood.material.setupLightingModel;
    let receiver=null, expectedFailure=null;
    if(mode==='attached'||mode.endsWith('-attached')||mode==='missing'){
      try {receiver=await site.atlasControl(geometry);}
      catch(error){if(mode!=='missing')throw error;expectedFailure=String(error);}
      if(mode==='missing' && !expectedFailure)throw Error('Unverified bank became active');
    }
    const events=[],motion=[],timings=[],motionReceipt=[];
    function apply(weight,solar){
      if(!receiver)return;
      receiver.weight.value=weight;
      receiver.screenReplacement.value=1-weight;
      receiver.solarTransfer.value=solar;
    }
    function signature(label){
      return {label,t:api.atmosphere.state.time,weather:api.atmosphere.state.weather,wind:api.atmosphere.state.wind,sun:api.atmosphere.state.sunDirection.toArray(),camera:api.camera.matrixWorld.toArray(),weight:receiver?.weight.value??0,screen:receiver?.screenReplacement.value??1,solar:receiver?.solarTransfer.value??0};
    }
    async function read(name,data){
      if(!data.every(Number.isFinite))throw Error('Nonfinite sensor '+name);
      const blob=new Blob([data]);
      const encoded=await new Promise(resolve=>{let f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);f.readAsDataURL(blob);});
      await window.saveOakStage(name,encoded);
    }
    async function snap(label){
      const gi=api.pipeline.screenLight, temporal=api.pipeline.temporal, old=gi?.updateBefore;
      if(!temporal||!gi)throw Error('High-profile temporal and SSGI required');
      let phase=0;api.pipeline.resetHistory();temporal._jitterIndex=0;
      gi.updateBefore=function(frame){const ref=Object.create(frame);ref.frameId=1000+phase++;return old.call(this,ref);};
      try{
        for(let i=0;i<64;i++)await frame();
        if(phase!==64)throw Error('Unexpected SSGI phase count '+phase);
        const target=temporal._resolveRenderTarget;
        const bits=await api.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
        await read(label+'-resolved',new Float32Array(new Float16Array(bits.buffer,bits.byteOffset,bits.length)));
        if(historyOnly){
          const pass=api.pipeline.scenePass;
          const target=pass.renderTarget,tex=pass.getTexture('velocity'),index=target.textures.indexOf(tex);
          if(index<0 || tex.name!=='velocity')throw Error('No current production velocity target');
          const motion=await api.renderer.readRenderTargetPixelsAsync(target,0,0,320,180,index);
          if(motion.BYTES_PER_ELEMENT!==2||motion.length!==320*180*4)throw Error('Unexpected velocity target format');
          await read(label+'-velocity',new Float32Array(new Float16Array(motion.buffer,motion.byteOffset,motion.length)));
          motionReceipt.push({label,index,target:tex.name,phaseFrames:phase,jitterStart:0,jitterIndex:temporal._jitterIndex});
        }
      }finally{gi.updateBefore=old;}
      for(const [tag,node] of [['opaque','beauty-opaque'],['diffuse','indirect'],['albedo','albedo']]){
        await api.captureLinear(node);const r=await api.captureLinear(node);await read(label+'-'+tag,r.data);
      }
      events.push(signature(label));
    }
    if(historyOnly){
      if(cost || !['bare','attached'].includes(mode))throw Error('Choose a bare or attached shutter');
      apply(1,1);await snap('start');await snap('repeat-start');
      await api.setWeather('sunset');app.setTime(44);
      // Update twice here so departure uses a genuinely static 44 s shutter too.
      app.setTime(44);apply(0,0);await snap('departure');
      await api.setWeather(weather);app.setTime(42);
      apply(1,1);await snap('returned-single');
      app.setTime(42);await snap('returned-settled');
    }else if(!cost){
      if(mode==='missing' && (wood.geometry!==originalGeometry || wood.material!==originalMaterial || wood.material.setupLightingModel!==originalSetup))throw Error('Failed bank mutated the original geometry or lighting');
      apply(0,0);await snap('original-state');
      if(mode!=='missing'){
        for(const [name,weight,solar] of [['quarter',.25,1],['half',.5,1],['three-quarter',.75,1],['bank',1,1],['live-solar',1,0]]){
          apply(weight,solar);await snap(name);
        }
        for(const t of [42.25,43,44]){
          app.setTime(t);apply(1,0);await snap('moving-'+String(t).replace('.','-'));
        }
        apply(0,0);
        const restoreTime=api.atmosphere.state.time;
        await api.setWeather('sunset');app.setTime(restoreTime);
        await snap('sunset-fallback');
        await api.setWeather(weather);app.setTime(42);
        apply(1,1);await snap('return-to-bank');
      }
    }else{
      apply(1,0);
      const run=async(count,offset,records)=>{
        const times=[];
        for(let i=0;i<count;i++){
          const raf=await new Promise(requestAnimationFrame);
          const index=(i+offset)%120,angle=-.25+.5*index/119;
          const t=42+index/30;
          window.__OAK_CLOCK__(t);
          site.setCamera(light,'mid',angle);
          const start=performance.now();api.pipeline.render();
          times.push({index,time:t,raf,cpuSubmitMs:performance.now()-start});
          if(records && (index===0 || index===119))motion.push(signature('orbit-'+index));
        }
        return times;
      };
      await run(120,0,false);
      for(let pass=0;pass<3;pass++){
        if(query)window.__worldTimes.arm();
        const f=await run(query?24:120,query?48:0,true);
        timings.push({frames:f,gpu:query?await window.__worldTimes.collect(24):null});
      }
    }
    return {source:diagnostic.commit,adapter:diagnostic.adapter,expectedFailure,events,motion,timings,motionReceipt};
  },{weather,mode,cost,query,geometry:manifest.geometrySHA256,historyOnly});
  if(errors.length)throw Error(errors.join('\n').slice(0,1000));
  await writeFile(path.join(output,'receipt.json'),JSON.stringify({source:data.source,bundle,mode,weather,files,...data},null,2));
}finally{await browser.close();}
