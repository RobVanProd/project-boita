import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial } from 'three';
import { exportSceneManifest } from '../src/tools/validation';

test('scene export records actual world transforms, shared materials and every instance without invented support', () => {
  const root = new Group(); root.name = 'world'; root.position.x = 10;
  const geometry = new BoxGeometry(2, 2, 2), material = new MeshStandardMaterial(); material.name = 'shared';
  const mesh = new Mesh(geometry, material); mesh.name = 'box'; root.add(mesh);
  const instanced = new InstancedMesh(geometry, material, 2); instanced.name = 'plants';
  instanced.setMatrixAt(0, new Matrix4().makeTranslation(5, 1, 2));
  instanced.setMatrixAt(1, new Matrix4().makeTranslation(-5, 2, 3)); root.add(instanced);
  const report = exportSceneManifest(root);
  assert.equal(report.objectCount, 3); assert.equal(report.instanceCount, 2); assert.equal(report.materials.length, 1);
  const plants = report.objects.find((object) => object.name === 'plants')!;
  assert.equal(plants.instances?.[0].worldTransform[12], 15);
  assert.deepEqual(plants.instances?.[0].worldBounds?.min, [14, 0, 1]);
  assert.deepEqual(plants.instances?.[0].worldBounds?.max, [16, 2, 3]);
  assert.equal(plants.lod.geometryErrorMetres, null); assert.equal(plants.lod.status, 'not-implemented');
  assert.equal(plants.collision.proxyId, null); assert.equal(plants.collision.validated, false);
  assert.deepEqual(exportSceneManifest(root), report);
  assert.equal(exportSceneManifest(root, { includeInstances: false }).objects.find((object) => object.name === 'plants')?.instances, undefined);
  geometry.dispose(); material.dispose();
});
