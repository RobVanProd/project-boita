import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SpotLight, Vector3, WebGPUCoordinateSystem } from 'three';
import { configurePracticalLight } from '../src/world/practical-light';

test('close bumper receivers stay inside the WebGPU headlamp projector',()=>{
  const light=new SpotLight(0xffe2ac,12246,62,.68,.28,2);
  light.position.set(0,0,0);
  light.target.position.set(0,0,-1);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  light.shadow.camera.coordinateSystem=WebGPUCoordinateSystem;
  light.shadow.updateMatrices(light);

  // Local optical-axis coordinates of the two registered self-lit front samples.
  const points=[new Vector3(-.0473,.0067,-.098),new Vector3(-.0473,.0281,-.098)];
  const inside=(point:Vector3)=>point.clone().applyMatrix4(light.shadow.matrix)
    .toArray().every(axis=>axis>0&&axis<1);
  assert.ok(points.every(point=>!inside(point)));

  configurePracticalLight(light,true);
  light.shadow.updateMatrices(light);
  assert.ok(points.every(inside));
  assert.ok(inside(new Vector3(0,0,-61)));
  assert.equal(light.distance,62);
  assert.equal(light.intensity,12246);
});
