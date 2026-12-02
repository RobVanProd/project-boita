import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, InstancedMesh, MeshBasicMaterial } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { retainInstanceMatrixUploads } from '../src/renderer/instance-matrix-uploads';

test('foliage matrix uploads track attribute versions, replacement allocations and rebound uniforms', () => {
  const vegetation = new Group(), mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 3);
  vegetation.add(mesh);
  let copies = 0, allocation = {};
  const backend = {
    get: () => ({buffer: allocation}),
    updateBinding: (_binding: object) => { copies++; },
  };
  retainInstanceMatrixUploads({backend} as unknown as WebGPURenderer, vegetation);
  const nodeUniform = {value: mesh.instanceMatrix.array};
  const binding = {nodeUniform};
  backend.updateBinding(binding); backend.updateBinding(binding);
  assert.equal(copies, 1);
  mesh.instanceMatrix.needsUpdate = true;
  backend.updateBinding(binding);
  assert.equal(copies, 2);
  allocation = {};
  backend.updateBinding(binding);
  assert.equal(copies, 3);
  nodeUniform.value = new Float32Array(16);
  backend.updateBinding(binding); backend.updateBinding(binding);
  nodeUniform.value = mesh.instanceMatrix.array;
  backend.updateBinding(binding);
  assert.equal(copies, 6);
  backend.updateBinding({});
  assert.equal(copies, 7);
});
