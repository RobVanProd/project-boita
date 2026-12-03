import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {classifyLateCasters,installStationCasterPrograms} from './station-caster-programs.mjs';
import {selectReplay,stationCasterRunner} from './station-caster-trial.mjs';

test('preparation accepts only complete matching recipes for the four witnessed draws',()=>{
  const hash=text=>createHash('sha256').update(text).digest('hex');
  const inputs=[['Sea grape: leaves','street 0',1],['Rooted roadside turf','cabin',113],
    ['Coastal live oak: leaves','cabin',113],['Coastal live oak: wood','cabin',113]];
  const recipes=inputs.map(([name])=>{
    const layout={bindGroupLayouts:[]},fixed={primitive:{topology:'triangle-list'}};
    const descriptor=hash(JSON.stringify({fixedHash:hash(JSON.stringify(fixed)),fragment:null,
      layoutHash:hash(JSON.stringify(layout)),stageOptions:hash('{"fragment":null,"vertex":{}}'),vertex:hash(name)}));
    return {label:'shadow',v:{source:name,options:{}},f:null,layout,fixed,descriptor};
  });
  const identity={source:'s',bundle:'b'}, rows=inputs.map(([name,pass,firstPose],i)=>({
    request:{descriptor:recipes[i].descriptor},firstDraw:{firstCaster:{name,pass},firstPose},earlierIdenticalRequests:[],
  }));
  const findings={...identity,matchedPoses:120,rows};
  assert.deepEqual(selectReplay(findings,{recipes},identity),recipes);
  assert.throws(()=>selectReplay(findings,{recipes},{source:'s',bundle:'other'}),/identity/);
  recipes[1].fixed.primitive.topology='line-list';
  assert.throws(()=>selectReplay(findings,{recipes},identity),/fingerprint/);
});

test('actual draws join exact descriptors, original geometry and matching camera plus target',async()=>{
  class Device {
    createRenderPipeline() {return {};}
    async createRenderPipelineAsync() {return {};}
  }
  const encoder=()=>class {
    setPipeline(){} draw(){} drawIndexed(){} drawIndirect(){} drawIndexedIndirect(){}
  };
  const Pass=encoder(), Bundle=encoder(), window={};
  const original=Device.prototype.createRenderPipeline;
  runInNewContext('('+installStationCasterPrograms.toString()+')()',{
    GPUDevice:Device,GPURenderPassEncoder:Pass,GPURenderBundleEncoder:Bundle,window,
    performance:{now:()=>performance.now(),getEntriesByName:()=>[{startTime:0,duration:1e8}]},
  });
  const device=new Device(), pass=new Pass(), label='renderPipeline_ShadowMaterial_1305';
  const first=device.createRenderPipeline({label});
  pass.setPipeline(first);pass.draw();
  const mesh={isMesh:true,name:'Coastal live oak: leaves',id:3,material:{id:12,name:'leaves',type:'ThinLeafMaterial'},geometry:{id:51,attributes:{position:{}}}};
  const camera={id:64,uuid:'shadow-camera'},target={uuid:'depth'},light={id:22,shadow:{map:target,camera}};
  let activeTarget=target, handle=first, create=false;
  const renderer={getRenderTarget:()=>activeTarget,_handleObjectFunction:()=>{
    if (create) handle=device.createRenderPipeline({label});
    pass.setPipeline(handle);pass.drawIndexed();
  }};
  window.__BIOTA_TRANSPORT__={renderer,scene:{traverse:visit=>visit(mesh)},atmosphere:{csm:{lights:[light]}}};
  const args=[mesh,{id:1305,type:'ShadowMaterial'},{name:'Shadow Map'},camera];
  renderer._handleObjectFunction(...args);
  window.__stationCasterPrograms.enter(113);
  create=true;
  activeTarget={uuid:'unrelated-map'};renderer._handleObjectFunction(...args);
  activeTarget=target;renderer._handleObjectFunction(...args);
  window.__finishPipelineIdentities=async()=>({pipelines:['A','A','B'].map((descriptor,i)=>({
    label,descriptor,vertex:i===2?'v1':'v0',fragment:'f',layout:'l',stageOptions:'s',fixedFunction:'fixed',method:'createRenderPipeline',
  }))});
  const capture=await window.__stationCasterPrograms.finish();
  assert.equal(Device.prototype.createRenderPipeline,original);
  const [same,variant]=classifyLateCasters(capture);
  assert.equal(same.request.caster.pass,'unmatched');
  assert.equal(same.earlierIdenticalDraws.length,2);
  assert.equal(same.earlierIdenticalDraws[0].firstCaster,null);
  assert.equal(variant.request.caster.pass,'street 0');
  assert.equal(variant.request.caster.geometryId,51);
  assert.equal(variant.request.caster.sourceMaterial[0].id,12);
  assert.equal(variant.firstDraw.firstPose,113);
  assert.equal(variant.earlierIdenticalRequests.length,0);
  assert.deepEqual(variant.settledStatesOfCaster[0].different,['vertex']);
});

test('the registered recorder is constructed from the exact archived route',()=>{
  const cwd=new URL('../../',import.meta.url);
  const original=execFileSync('git',['cat-file','blob','4b497d5b223f66277239bbb50503422982f159c7'],{cwd,encoding:'utf8'});
  const runner=stationCasterRunner(original);
  assert.match(runner,/window\.__stationCasterPrograms\.enter\(i\)/);
  assert.equal((runner.match(/for\(const i of route\)/g) ?? []).length,1);
  assert.throws(()=>stationCasterRunner('unrecognized recorder'));
  const read=rel=>JSON.parse(gunzipSync(readFileSync(new URL(rel,cwd))));
  const historical=read('docs/media/interactive-performance/f701906/first-use/candidate-trace.json.gz');
  assert.equal(historical.settings.commit,'30d509ddb014373cf15c8aadb0c2119430ee60ab');
  assert.deepEqual(historical.audit.pipelines.map(r=>[r.frame,r.ancestry[0]]),[
    [1,'Sea grape: leaves'],[113,'Rooted roadside turf'],[113,'Coastal live oak: leaves'],[113,'Coastal live oak: wood'],
  ]);
  const direct=read('docs/media/coastal-d1c0706/station-first-playable.json.gz');
  assert.equal(direct.witnesses.length,480);
});
