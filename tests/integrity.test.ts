import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedInterleavedBuffer, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicMaterial } from 'three';
import { validateAssets, validateGeometry, validateObjectTree } from '../src/tools/validation';

test('asset manifest rejects missing provenance, duplicate IDs and nonfinite dimensions', () => {
  const valid = { id: 'original-road', kind: 'mesh', source: 'Original procedural BIOTA geometry', license: 'Project source license', version: '1', seed: 42, dimensions: [330, 0.2, 6.9] as [number, number, number] };
  assert.deepEqual(validateAssets([valid]), []);
  assert.ok(validateAssets([]).length);
  assert.ok(validateAssets([valid, valid]).some((e) => e.includes('Duplicate')));
  assert.ok(validateAssets([{ ...valid, source: '', license: '', dimensions: [1, Number.NaN, 1] }]).length >= 3);
});

test('geometry audit catches invalid shader inputs and illegal indices', () => {
  const good = new BoxGeometry(1, 1, 1);
  assert.deepEqual(validateGeometry(good), []);
  const bad = new BufferGeometry();
  bad.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, Number.NaN, 0, 0, 1, 0]), 3));
  bad.setIndex([0, 1, 8]);
  const errors = validateGeometry(bad, 'bad');
  assert.ok(errors.some((e) => e.includes('nonfinite')));
  assert.ok(errors.some((e) => e.includes('index outside')));
  good.dispose(); bad.dispose();
});

test('interleaved instance history uses one matrix per instance, while vertex attributes still match position', () => {
  const geometry = new BoxGeometry();
  const history = new InstancedInterleavedBuffer(new Float32Array(2 * 16), 16, 1);
  geometry.setAttribute('previousColumn', new InterleavedBufferAttribute(history, 4, 0));
  assert.deepEqual(validateGeometry(geometry), []);
  const shortNormals = new InterleavedBuffer(new Float32Array(6), 3);
  geometry.setAttribute('normal', new InterleavedBufferAttribute(shortNormals, 3, 0));
  assert.ok(validateGeometry(geometry).some((error) => error.includes('normal: vertex count mismatch')));
  geometry.dispose();
});

test('object audit rejects nonfinite transforms across a scene hierarchy', () => {
  const root = new Group();
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  root.add(mesh);
  assert.deepEqual(validateObjectTree(root), []);
  mesh.position.z = Number.POSITIVE_INFINITY;
  assert.ok(validateObjectTree(root).some((e) => e.includes('nonfinite transform')));
  mesh.geometry.dispose(); mesh.material.dispose();
});
