import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {registerInstanceAliases,aliasSpec} from './station-instance-alias.mjs';
import {scoreOrdinaryDepth} from './station-caster-trial.mjs';
const archive=process.argv[2] ?? new URL('../../docs/media/coastal-d1c0706/station-casters/',import.meta.url);
function load(arm,file) {
  const name=arm+'-'+file+'.json.gz';
  return JSON.parse(gunzipSync(readFileSync(archive instanceof URL?new URL(name,archive):path.join(archive,name))));
}
const source=load('source','caster-findings'),programs=load('source','caster-programs');
const registration=registerInstanceAliases(source.rows,programs);
const spec=aliasSpec(registration);
const a=load('alias-control','caster-findings'),b=load('alias-treated','caster-findings');
const ra=load('alias-control','trace-foreground'),rb=load('alias-treated','trace-foreground');
for (const f of [a,b]) {
  assert.equal(f.matchedPoses,120); assert.equal(f.source,source.source);assert.equal(f.bundle,source.bundle);
}
assert.deepEqual(ra.witnesses,rb.witnesses);
assert.equal(ra.witnesses.length,120);
for(const [arm,flag] of [[a,false],[b,true]]) {
  assert.equal(arm.alias.active,flag);
  for(const s of spec) {
    assert.deepEqual(arm.alias.modules.filter(x=>x.name===s.name).map(x=>x.reused),[flag]);
    assert.deepEqual(arm.alias.pipelines.filter(x=>x.name===s.name).map(x=>x.handleReused),[flag]);
  }
}
const draws=report=>report.frames.map(f=>[f.frame,Object.fromEntries(Object.entries(f.counts)
  .filter(([,v])=>v.draws).map(([k,v])=>[k,v.draws]))]);
assert.deepEqual(draws(ra),draws(rb));
assert.deepEqual(a.depth,b.depth);
assert.equal(a.depth.length,9);
assert.equal(a.rows.length,4);assert.equal(b.rows.length,4);
const targets=a.rows.map((r,i)=>{
  const q=b.rows[i];
  assert.equal(r.request.descriptor,q.request.descriptor);
  assert.equal(r.firstDraw.draws,q.firstDraw.draws);assert.equal(r.firstDraw.firstPose,q.firstDraw.firstPose);
  assert.equal(r.firstDraw.firstCaster.pass,q.firstDraw.firstCaster.pass);
  return {name:r.request.caster.name,pass:r.firstDraw.firstCaster.pass,draws:r.firstDraw.draws};
});
const pilot=load('builder-b896','caster-findings'),actual=load('builder-b896','trace-foreground'),inventory=load('builder-b896','caster-programs');
assert.equal(pilot.source,'b8960cf8543b3be2235a76d3cd5916a31a4d6e56');
assert.equal(pilot.bundle,'b56dda425bfb603dbddef944f95e6053f893924a55b5262b32662e7995e667ae');
assert.ok(!inventory.alias && !inventory.prewarm);
const candidate=scoreOrdinaryDepth(a,ra,pilot,actual);
assert.deepEqual(candidate,pilot.controlComparison);
assert.equal(candidate.passed,true);
const startup=inventory.requests.filter(r=>r.pose===null);
assert.equal(pilot.rows.length,0);assert.equal(inventory.requests.length,startup.length);
console.log(JSON.stringify({source:source.source,bundle:source.bundle,poses:ra.witnesses.length,
  comparedVertexPrograms:registration.reduce((n,r)=>n+r.controls.length,0),reusedModulesAndPipelines:spec.length,
  matchedDraws:draws(ra).flatMap(([,v])=>Object.values(v)).reduce((n,k)=>n+k,0),
  matchedDepthMaps:a.depth.length,matchedDepthValues:a.depth.reduce((n,d)=>n+d.width*d.height,0),targets,
  builder:{source:pilot.source,bundle:pilot.bundle,startupShadowRequests:startup.length,
    distinctStartupDescriptors:new Set(startup.map(r=>r.descriptor)).size,lateShadowRequests:pilot.rows.length,
    matchedPoseCount:candidate.matchedWitnesses,ordinaryDraws:candidate.ordinaryDraws,matchedDepthValues:candidate.matchedDepthTexels}},null,2));
