import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Object3D,Vector3} from 'three';
import {layout} from '../../src/world/layout.ts';
import {createTrafficRoute,CRUISE_SPEED} from '../../src/world/traffic-route.ts';
import {CabinSunVisibility} from '../../src/renderer/cabin-sun.ts';

// Mirrors createVehicles' registered hero phase and submission-study's physical camera.
// Exercise the shipping visibility method on each pair of world transforms.
const r=JSON.parse(readFileSync(new URL('./station-replay.json',import.meta.url)));
const route=createTrafficRoute(layout), phase=route.phaseAt(6,-1)-42*CRUISE_SPEED;
const state={vehicle:new Object3D(),center:new Vector3(),eye:new Vector3(),light:{shadow:{}},weight:{value:0}};
const camera=new Object3D(), samples=[];
for (let pose=0;pose<r.frames;pose++) {
  const t=Math.max(0,(pose-r.stationaryFrames+1)/(r.frames-r.stationaryFrames)),u=t*t*(3-2*t);
  camera.position.fromArray(r.eyeStart.map((v,i)=>v+(r.eyeEnd[i]-v)*u));
  state.vehicle.position.copy(route.sample(r.startTime+pose/r.fps,CRUISE_SPEED,phase).position);
  CabinSunVisibility.prototype.update.call(state,camera);
  samples.push({pose,metres:state.eye.distanceTo(state.center),weight:state.weight.value,autoUpdate:state.light.shadow.autoUpdate});
}
assert.equal(samples.find(s=>s.autoUpdate)?.pose,113);
assert.equal(samples.filter(s=>s.autoUpdate).length,7);
console.log(JSON.stringify({source:'d1c0706',frames:samples.length,firstActivation:113,
  samples:[0,1,111,112,113,114,119].map(i=>samples[i])},null,2));
