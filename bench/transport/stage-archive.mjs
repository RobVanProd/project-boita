// Stage only an ignored QA copy of the owner's archived source and exact original public distribution.
import {cp,readFile,writeFile,mkdir,symlink,stat} from 'node:fs/promises';
import path from 'node:path';
const [source,distribution,stage]=process.argv.slice(2).map(p=>path.resolve(p));
const allowed=path.resolve('bench/results/transport')+path.sep;
if(!stage.startsWith(allowed)||await stat(stage).then(()=>true).catch(()=>false))throw Error('Use an unused staging directory below bench/results/transport.');
await cp(source,stage,{recursive:true});await symlink(distribution,path.join(stage,'public'),process.platform==='win32'?'junction':'dir');
await mkdir(path.join(stage,'bench/transport'),{recursive:true});
for(const file of ['fixture.ts','export.ts','bake.ts'])await cp(path.join('bench/transport',file),path.join(stage,'bench/transport',file));
for(const file of ['transport-inspection.ts','transport-channels.ts'])await cp(path.join('src/renderer',file),path.join(stage,'src/renderer',file));
await cp('assets/sky-transport.json',path.join(stage,'assets/sky-transport.json'));
const main=path.join(stage,'src/main.ts'),original=await readFile(main,'utf8'),marker='    pipeline=new ImagePipeline(';
if(!original.includes(marker)||!original.includes('wireControls();updateCamera(0);pipeline.render();'))throw Error('Unknown archived boot code; inspect before applying an instrumentation hook.');
const imports="import { PostProcessing as FixturePost } from 'three/webgpu';\nimport { TransportInspection,readLinearTarget } from './renderer/transport-inspection';\nimport { installTransportChannels } from './renderer/transport-channels';\n";
const instrumented=original.replace(marker,"    if(new URLSearchParams(location.search).get('transportFixture')==='1')installTransportChannels(context.renderer);\n"+marker).replace('wireControls();updateCamera(0);pipeline.render();',`wireControls();updateCamera(0);pipeline.render();
    if(new URLSearchParams(location.search).get('transportFixture')==='1' && ['localhost','127.0.0.1'].includes(location.hostname)){
      const readback=new TransportInspection(context.renderer,scene,camera);
      Object.assign(window,{__BIOTA_TRANSPORT__:{scene,camera,renderer:context.renderer,atmosphere,pipeline,
        stopLoop:()=>context.renderer.setAnimationLoop(null),setWeather:(w:Weather)=>setWeather(w,true),
        captureLinear:(mode)=>readback.read(mode),captureCompositeLinear:async()=>{
          const previous=scene.fog;scene.fog=null;const reader=new FixturePost(context.renderer,pipeline.litTarget);reader.outputColorTransform=false;
          const noise=pipeline.disposables.find(p=>p.sliceCount&&p.stepCount),initial=noise?.updateBefore;let phase=0;if(initial)noise.updateBefore=function(frame){const f=Object.create(frame);f.frameId=phase;return initial.call(this,f)};
          try{let sample;for(let i=0;i<12;i++){phase=i;await new Promise(done=>requestAnimationFrame(done));reader.render();const next=await readLinearTarget(context.renderer,pipeline.litTarget.renderTarget);
            if(!sample)sample=next;else for(let j=0;j<sample.data.length;j++)sample.data[j]+=next.data[j];}
            for(let i=0;i<sample.data.length;i++)sample.data[i]/=12;return {...sample,samples:12};
          }finally{if(initial)noise.updateBefore=initial;scene.fog=previous;reader.dispose();}
        }}});
    }`);
await writeFile(main,imports+instrumented);
console.log('Archived renderer staged with diagnostic readback only in',stage);
