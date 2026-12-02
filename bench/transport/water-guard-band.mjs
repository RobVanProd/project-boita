/** Move the lens's principal point by an exact pixel offset, holding all world
 * rays in the overlapping part of the two images fixed. Inspect the same water
 * at the viewport margin and well inside the frame. */
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {PNG} from 'pngjs';

const [base,out,expected]=process.argv.slice(2),url=new URL(base);
if(!['127.0.0.1','localhost'].includes(url.hostname)||!out||!/^[0-9a-f]{64}$/.test(expected))throw Error('Expected a local production preview, destination and bundle SHA-256.');
const config=JSON.parse(await readFile(new URL('./holdout-poses.json',import.meta.url),'utf8'));
const pose=config.poses.find(p=>p.id==='shoal'),dx=288,w=1920,h=1080;
const offsets=[1,3,6,9,12,18,25,40,70,128,192,300,480,640];
const rows=Array.from({length:49},(_,j)=>640+j*8);
await mkdir(out,{recursive:true});
url.search=new URLSearchParams({quality:'high',preset:'V2',weather:pose.weather,time:'42',freeze:'1',hideUI:'1',transportFixture:'1'});
const browser=await chromium.launch({channel:'chrome',headless:false});
try{
  const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.status()+' '+r.url());});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.__BIOTA__?.ready||!document.querySelector('#unsupported')?.hidden,null,{timeout:180000});
  if(!await page.evaluate(()=>window.__BIOTA__?.ready))throw Error('Production initialization failed '+errors);
  const src=await page.locator('script[src]').first().getAttribute('src');
  const hash=createHash('sha256').update(await(await page.request.get(new URL(src,url).href)).body()).digest('hex');
  if(hash!==expected)throw Error('Wrong production bundle '+hash);
  await page.locator('#show-ui').evaluate(e=>e.style.visibility='hidden');
  const diagnostic=await page.evaluate(async p=>{
    const {camera,controls,pipeline,stopLoop}=window.__BIOTA_TRANSPORT__;
    await stopLoop();
    controls.minPolarAngle=0;controls.maxPolarAngle=Math.PI;controls.minDistance=0;controls.maxDistance=Infinity;
    camera.position.fromArray(p.eye);controls.target.fromArray(p.target);camera.lookAt(controls.target);
    camera.fov=p.fov;camera.near=p.near;camera.far=p.far;camera.updateProjectionMatrix();controls.update();
    pipeline.resetHistory();return window.__BIOTA__.getDiagnostics(false);
  },pose);
  if(diagnostic.backend!=='webgpu'||diagnostic.adapter.architecture!=='rdna-3'||diagnostic.quality!=='high'||diagnostic.time!==42||
    diagnostic.errors.length||diagnostic.assetErrors.length||diagnostic.geometryErrors.length||
    !diagnostic.assets.some(a=>a.id==='city-sample-city-04'&&a.count>0)||
    [diagnostic.outputResolution,diagnostic.internalResolution].some(r=>r.width!==w||r.height!==h))throw Error('Invalid scene configuration');
  const sourceCheck=process.argv.includes('sources');
  if(sourceCheck)await page.evaluate(()=>{
    const t=window.__BIOTA_TRANSPORT__,backend=t.renderer.backend,draw=backend.draw;
    const water=t.scene.getObjectByName('Continuous analytic coastal surface');
    backend.draw=function(object,...args){
      if(object.object===water)window.waterRenderObject=object;
      return draw.call(this,object,...args);
    };
  });
  const modes=process.argv.includes('components')?['ordinary','no-transmission','sky-reflection','scattering','flat']:['ordinary'];
  for(const [mode,nameOfMode] of modes.entries()){
  const destination=modes.length>1?path.join(out,nameOfMode):out;await mkdir(destination,{recursive:true});
  if(modes.length>1)await page.evaluate(value=>{
    const water=window.__BIOTA_TRANSPORT__.scene.getObjectByName('Continuous analytic coastal surface');
    if(!water?.material.userData.coastalWaterStudy)throw Error('Missing registered private optical control');
    water.material.userData.coastalWaterStudy.value=value;
  },mode);
  const observations={};
  for(const [name,shift] of [['base',0],['left',-dx],['right',dx],['repeat',0]]){
    const draw=await page.evaluate(async({shift,w,offsets,rows,count})=>{
      const {camera,renderer,pipeline}=window.__BIOTA_TRANSPORT__;
      camera.filmOffset=2*Math.tan(camera.fov*Math.PI/360)*camera.aspect*camera.getFilmWidth()*shift/w;
      camera.updateProjectionMatrix();pipeline.resetHistory();
      for(let i=0;i<count;i++){pipeline.render();if(i%8===7)await renderer.backend.device.queue.onSubmittedWorkDone();}
      const samples={scene:{},lit:{}};
      for(const [stage,target] of [['scene',pipeline.scenePass.renderTarget],['lit',pipeline.litTarget.renderTarget]]){
        const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,target.width,target.height,0);
        if(!(pixels instanceof Uint16Array)||target.width!==w)throw Error('Expected native RGBA16F');
        const half=v=>(v&32768?-1:1)*(v>>10&31?2**((v>>10&31)-15)*(1+(v&1023)/1024):2**-14*(v&1023)/1024);
        const stride=(pixels.length-4*w)/(target.height-1);
        for(const side of ['left','right'])for(const d of offsets){
          const x=(side==='left'?d:w-1-d)-shift;if(x<0||x>=w)continue;
          samples[stage][side+d]=rows.map(y=>{
            const i=y*stride+x*4;
            return half(pixels[i])*.2126+half(pixels[i+1])*.7152+half(pixels[i+2])*.0722;
          });
        }
      }
      return {samples,view:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray()};
    },{shift,w,offsets,rows,count:modes.length>1?24:64});
    const bytes=await page.screenshot({path:path.join(destination,name+'.png')}),im=PNG.sync.read(bytes);
    const display={};
    for(const side of ['left','right'])for(const d of offsets){
      const x=(side==='left'?d:w-1-d)-shift;if(x<0||x>=w)continue;
      display[side+d]=rows.map(y=>{const i=4*(y*w+x);return im.data[i]*.2126+im.data[i+1]*.7152+im.data[i+2]*.0722;});
    }
    if(sourceCheck){
      const snapshot=await page.evaluate(async({shift,w,offsets,rows})=>{
        const {renderer}=window.__BIOTA_TRANSPORT__,obj=window.waterRenderObject;
        if(!obj)throw Error('No ordinary water surface draw');
        const device=renderer.backend.device,bindings=obj.getBindings().flatMap(g=>g.bindings);
        const textures=bindings.filter(b=>b.texture?.isFramebufferTexture||b.texture?.isDepthTexture);
        const read={};
        for(const b of textures){
          const gpu=renderer.backend.get(b.texture).texture;
          if(gpu.width!==w||gpu.height!==1080)continue;
          const depth=b.texture.isDepthTexture===true;
          const pts=[];
          for(const side of ['left','right'])for(const delta of offsets){
            const x=(side==='left'?delta:w-1-delta)-shift;
            if(x>=0&&x<w)for(const y of rows)pts.push(x,y);
          }
          const xy=new Uint32Array(pts);
          const into=(size,usage)=>device.createBuffer({size,usage});
          const coords=into(xy.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
          const bytes=xy.length*8;
          const output=into(bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
          const copy=into(bytes,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
          try{
            device.queue.writeBuffer(coords,0,xy);
            const shader=device.createShaderModule({code:
              '@group(0) @binding(0) var src: '+(depth?'texture_depth_2d':'texture_2d<f32>')+
              '; @group(0) @binding(1) var<storage,read> p:array<vec2u>; @group(0) @binding(2) var<storage,read_write> dst:array<vec4f>;'+
              '@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){ if(id.x>=arrayLength(&p)){return;} dst[id.x]=vec4f(textureLoad(src,vec2i(p[id.x]),0)); }'});
            const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module:shader,entryPoint:'main'}});
            const binds=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
              {binding:0,resource:gpu.createView(depth?{aspect:'depth-only'}:{})},{binding:1,resource:{buffer:coords}},{binding:2,resource:{buffer:output}}]});
            const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
            pass.setPipeline(pipeline);pass.setBindGroup(0,binds);pass.dispatchWorkgroups(Math.ceil(xy.length/128));pass.end();
            encoder.copyBufferToBuffer(output,0,copy,0,bytes);device.queue.submit([encoder.finish()]);
            await copy.mapAsync(GPUMapMode.READ);
            read[b.name]={format:gpu.format,depth,points:pts,rgba:Array.from(new Float32Array(copy.getMappedRange()))};
          }finally{coords.destroy();output.destroy();copy.destroy();}
        }
        return {shader:obj.getNodeBuilderState().fragmentShader,read};
      },{shift,w,offsets,rows});
      if(!Object.keys(snapshot.read).length)throw Error('No viewport texture sources found');
      await writeFile(path.join(destination,name+'-sources.json'),JSON.stringify(snapshot.read));
      await writeFile(path.join(destination,'water.wgsl'),snapshot.shader);
    }
    observations[name]={...draw,samples:{...draw.samples,display},shift,sha256:createHash('sha256').update(bytes).digest('hex')};
    console.log('Captured',nameOfMode,name);
  }
  const median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
  const measurements={};
  for(const stage of ['scene','lit','display']){
    measurements[stage]={};
    for(const side of ['left','right'])for(const d of offsets){
      const key=side+d,orig=observations.base.samples[stage][key],guard=observations[side].samples[stage][key],repeat=observations.repeat.samples[stage][key];
      measurements[stage][key]={edge:median([...orig]),guard:median([...guard]),
        bias:median(orig.map((v,i)=>v-guard[i])),mad:median(orig.map((v,i)=>Math.abs(v-guard[i]))),
        repeatMAD:median(orig.map((v,i)=>Math.abs(v-repeat[i])))};
    }
  }
  for(const [name,a] of Object.entries(observations)){
    const registered=observations.base.projection;
    const delta=a.projection[8]-registered[8];
    if(Math.abs(delta-2*a.shift/w)>1e-6||a.view.some((n,i)=>Math.abs(n-observations.base.view[i])>1e-7))
      throw Error('Optical registration failed for '+name);
  }
  if(errors.length)throw Error(errors.join('\n'));
  // Test native same-ray rows. The linear and display gates independently
  // catch a lost backdrop even when exposure or temporal processing changes.
  if(process.argv.includes('verify')){
    for(const side of ['left','right'])for(const d of [1,3,6,9,12,18,25]){
      const key=side+d,scene=measurements.scene[key],display=measurements.display[key];
      if(Math.abs(scene.bias)>.002||scene.mad>.004||Math.abs(display.bias)>2)
        throw Error('Viewport seam at '+key+' '+JSON.stringify({scene,display}));
    }
  }
  await writeFile(path.join(destination,'guard.json'),JSON.stringify({bundle:hash,weather:pose.weather,pose,diagnostic,rows,offsets,measurements,observations})+'\n');
  }
}finally{await browser.close();}
