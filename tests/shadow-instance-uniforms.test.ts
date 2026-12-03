import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, InstancedMesh, MeshBasicMaterial, Object3D } from 'three';
import type { NodeBuilder, WebGPURenderer } from 'three/webgpu';
import { buffer } from 'three/tsl';
import { stabilizeShadowInstanceUniforms } from '../src/renderer/shadow-instance-uniforms';

function fixture() {
  const original = () => ({
    material: new MeshBasicMaterial(),
    shaderStage: 'vertex',
    getUniformFromNode(...params: Parameters<NodeBuilder['getUniformFromNode']>) { return { name: params[3] }; },
  } as unknown as NodeBuilder);
  const backend = { createNodeBuilder: (_object: Object3D) => original() };
  const mesh = new InstancedMesh(new BufferGeometry(), new MeshBasicMaterial(), 1);
  const renderer = { backend } as unknown as WebGPURenderer;
  const release = stabilizeShadowInstanceUniforms(renderer);
  return { backend, mesh, release };
}

test('instance uniforms keep stable, distinct names across independent shadow builders', () => {
  const { backend, mesh, release } = fixture();
  try {
    const buildNames = () => {
      const builder = backend.createNodeBuilder(mesh);
      Object.assign(builder.material, { isShadowPassMaterial: true });
      const history = buffer(mesh.instanceMatrix.array, 'mat4', 1);
      const current = buffer(mesh.instanceMatrix.array, 'mat4', 1);
      return [history, current, history, current].map(node => builder.getUniformFromNode(node, 'buffer', 'vertex').name);
    };
    const first = buildNames();
    assert.ok(first[0] && first[1] && first[0] !== first[1]);
    assert.deepEqual(first, [first[0], first[1], first[0], first[1]]);
    assert.deepEqual(buildNames(), first);
  } finally { release(); }
});

test('instance naming is limited to anonymous vertex matrices bound to the instanced shadow draw', () => {
  const { backend, mesh, release } = fixture();
  const matrix = buffer(mesh.instanceMatrix.array, 'mat4', 1);
  const other = buffer(new Float32Array(16), 'mat4', 1);
  try {
    const builder = backend.createNodeBuilder(mesh);
    assert.equal(builder.getUniformFromNode(matrix, 'buffer', 'vertex').name, undefined);
    Object.assign(builder.material, { isShadowPassMaterial: true });
    assert.equal(builder.getUniformFromNode(matrix, 'buffer', 'fragment').name, undefined);
    assert.equal(builder.getUniformFromNode(other, 'buffer', 'vertex').name, undefined);
    assert.equal(builder.getUniformFromNode(matrix, 'buffer', 'vertex', 'AuthoredMatrix').name, 'AuthoredMatrix');
    assert.ok(builder.getUniformFromNode(matrix, 'buffer', 'vertex').name);

    const nonInstanced = backend.createNodeBuilder(new Object3D());
    Object.assign(nonInstanced.material, { isShadowPassMaterial: true });
    assert.equal(nonInstanced.getUniformFromNode(matrix, 'buffer', 'vertex').name, undefined);
  } finally { release(); }
  const restored = backend.createNodeBuilder(mesh);
  Object.assign(restored.material, { isShadowPassMaterial: true });
  assert.equal(restored.getUniformFromNode(matrix, 'buffer', 'vertex').name, undefined);
});
