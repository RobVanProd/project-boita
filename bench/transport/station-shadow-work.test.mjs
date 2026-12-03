import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {installStationShadowWork} from './station-shadow-work.mjs';
import {scoreShadowWork,workRunner} from './station-shadow-work-trial.mjs';
import {execFileSync} from 'node:child_process';
import {joinShadowCost} from './station-shadow-cost.mjs';

test('CPU arm records exclusive nested timing and joins it only to the matched mesh, source and pose',()=>{
  const camera={},target={},geometry={id:14},material={side:0},obj={id:8,name:'body',geometry};
  const noop=()=>{};
  const renderer={getRenderTarget:()=>target,backend:{draw:noop},_objects:{get:noop},_nodes:{
    needsRefresh:()=>true,updateBefore:noop,updateForRender:noop,updateAfter:noop},
    _geometries:{updateForRender:noop},_bindings:{updateForRender:noop},_pipelines:{updateForRender:noop},
    renderObject(){this._objects.get();this._bindings.updateForRender();this.backend.draw();}};
  let now=0;const window={};
  runInNewContext('('+installStationShadowWork.toString()+')("stages")',{window,performance:{now:()=>++now}});
  window.__BIOTA_TRANSPORT__={renderer,atmosphere:{csm:{lights:[{shadow:{camera,map:target}}]}}};
  window.__stationShadowAudit.begin(45);renderer.renderObject(obj,{},camera,geometry,material);
  window.__stationShadowAudit.end();
  const audit=window.__stationShadowAudit.finish(),t=audit.frames[0].times['0'];
  assert.deepEqual(Array.from(t['backend draw']),[1,1,1]);assert.deepEqual(Array.from(t.renderObject),[1,7,4]);
  const empty=()=>({'0':[],'1':[],'2':[],cabin:[]});
  const f0=empty(),f45=empty();f0['0'].push([1,2,3,4,5,1]);f45['0'].push([1,2,3,4,5,1]);
  const common={bundle:'test',settings:{commit:'test'},witnesses:['fixed']};
  const opening={i:0,draws:f0,callbacks:{'0':1,'1':0,'2':0,cabin:0}};
  audit.frames.unshift(opening);
  const acts={...common,audit:{mode:'identity',frames:[opening,{i:45,draws:f45,callbacks:opening.callbacks}],logicalMeshes:{1:8},meshes:audit.meshes}};
  const result=joinShadowCost(acts,{...common,audit});
  assert.equal(result.cascades['0'].alwaysHitSources,1);assert.equal(result.cascades['0'].stageTotals['binding update'].alwaysHitMs,1/67);
  assert.throws(()=>joinShadowCost(acts,{...common,bundle:'different',audit}),/Mismatched/);
  assert.throws(()=>joinShadowCost(acts,{...common,audit:{...audit,meshes:{8:{name:'other'}}}}),/Mesh identity/);
});

test('native identities retain buffer byte ranges, dynamic slices, draw count, target and stencil state',()=>{
  class Texture{createView(){return {};}}
  class Pass{}
  for(const k of ['setPipeline','setIndexBuffer','setVertexBuffer','setBindGroup','setViewport','setScissorRect','setBlendConstant',
    'setStencilReference','beginOcclusionQuery','endOcclusionQuery','executeBundles','draw','drawIndexed','drawIndirect','drawIndexedIndirect'])Pass.prototype[k]=()=>{};
  class Encoder{beginRenderPass(){return new Pass();}}
  class Device {createRenderPipeline(){return {};} async createRenderPipelineAsync(){return {};}}
  const window={},camera={},target={},geometry={id:4},material={side:0},obj={name:'oak'},vertex={size:80},index={size:120},bind={};
  let pipeline;
  let p,tweak={};
  const renderer={getRenderTarget:()=>target,renderObject:()=>{
    p.setPipeline(pipeline);p.setVertexBuffer(0,tweak.vertex??vertex,tweak.offset??4);p.setIndexBuffer(index,'uint16');
    if(tweak.stale)p.setVertexBuffer(1,tweak.stale);if(tweak.extra)p.setVertexBuffer(3,tweak.extra);
    p.setBindGroup(0,tweak.bind??bind,new Uint32Array([999,tweak.dynamic??256,777]),1,1);
    p.setStencilReference(tweak.stencil??0);
    if(tweak.query)p.beginOcclusionQuery(0);
    p.drawIndexed(tweak.count??24,1,2,0,0);
  }};
  runInNewContext('('+installStationShadowWork.toString()+')("identity-active-slots")',{window,performance,GPUDevice:Device,GPUTexture:Texture,GPUCommandEncoder:Encoder,GPURenderPassEncoder:Pass});
  pipeline=new Device().createRenderPipeline({vertex:{buffers:[{attributes:[]},null]}});
  window.__BIOTA_TRANSPORT__={renderer,atmosphere:{csm:{lights:[{shadow:{camera,map:target}}]}}};
  const tex=new Texture(),other=new Texture();
  const variants=[{}, {}, {dynamic:512},{bind:{}},{offset:8},{vertex:{size:80}},{count:30},{tex:other},{stencil:2},{query:true},{stale:{size:80},extra:{size:128}}];
  for(const [i,t] of variants.entries()){
    tweak=t;window.__stationShadowAudit.begin(i);
    p=new Encoder().beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:(t.tex??tex).createView()}});
    renderer.renderObject(obj,{},camera,geometry,material);
    window.__stationShadowAudit.end();
  }
  const rows=window.__stationShadowAudit.finish().frames.map(f=>Array.from(f.draws['0'][0]));
  assert.deepEqual(rows[0],rows[1]);
  for(const i of [2,3]){assert.equal(rows[i][2],rows[0][2]);assert.notEqual(rows[i][3],rows[0][3]);}
  for(const i of [4,5]){assert.equal(rows[i][1],rows[0][1]);assert.notEqual(rows[i][2],rows[0][2]);}
  assert.notEqual(rows[6][0],rows[0][0]);
  for(const i of [7,8]){assert.equal(rows[i][3],rows[0][3]);assert.notEqual(rows[i][4],rows[0][4]);}
  assert.equal(rows[9][5],0);
  assert.notEqual(rows[10][4],rows[0][4]);assert.equal(rows[10][6],rows[0][6]);
  for(const i of [2,3,4,5,6,7,8])assert.notEqual(rows[i][6],rows[0][6]);
});

test('holdout only credits signatures seen during the frozen opening and rejects lost commands',()=>{
  const witnesses=Array.from({length:120},(_,i)=>String(i));
  const frames=witnesses.map((_,i)=>({i,unexaminedBundleExecutions:0,draws:{
    '0':[[1,2,3,4,i<80?5:6,1]],'1':[],'2':[],cabin:[]}}));
  const record={settings:{commit:'fake'},bundle:'fake',audit:{mode:'identity',frames},witnesses};
  const ref={witnesses,frames:witnesses.map(()=>({counts:{'shadow 0/mock':{draws:1}}}))};
  const score=scoreShadowWork(record,ref).cascades['0'];
  assert.equal(score.drawCount,67);assert.equal(score.openingHits.fullNativeState,35);
  assert.equal(score.openingHits.geometryAndDraw,67);
  frames[8].unexaminedBundleExecutions=1;assert.throws(()=>scoreShadowWork(record,ref),/bundle/);
  frames[8].unexaminedBundleExecutions=0;frames[8].draws['0']=[];assert.throws(()=>scoreShadowWork(record,ref),/Missing native/);
});

test('observer arms preserve the registered station run and never substitute a shader',()=>{
  const source=execFileSync('git',['cat-file','blob','4b497d5b223f66277239bbb50503422982f159c7'],{cwd:new URL('../../',import.meta.url),encoding:'utf8'});
  for(const mode of ['stages','identity']) {
    const script=workRunner(source,mode);assert.match(script,/window\.__submissionAudit=window\.__stationShadowAudit/);
    assert.doesNotMatch(script,/installInstanceAliases|installTerrainPrewarm/);
  }
});
