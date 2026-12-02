import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Bone,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshBasicMaterial,
  Ray,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { PosedWindshieldMesh } from '../src/atmosphere/windshield-posed';

test('an articulated reflection blocker follows joint blending and sliding finger pads in its first refit', () => {
  const geometry = new BufferGeometry();
  const rest = new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3);
  geometry.setAttribute('position', rest);
  geometry.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 4));
  geometry.setAttribute(
    'skinWeight',
    new Float32BufferAttribute([0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0], 4),
  );
  const a = new Bone(),
    b = new Bone(),
    arm = new SkinnedMesh(geometry, new MeshBasicMaterial());
  arm.add(a, b);
  arm.updateMatrixWorld(true);
  arm.bind(new Skeleton([a, b]));
  const model = new PosedWindshieldMesh(arm, true);
  assert.equal(model.update(), false);
  b.position.x = 4;
  arm.updateMatrixWorld(true);
  assert.equal(model.update(), true);
  const meshRay = (x: number) => new Ray(new Vector3(x, 0.2, 1), new Vector3(0, 0, -1));
  assert.equal(model.tree.raycastFirst(meshRay(0.2), DoubleSide), null);
  assert.ok(model.tree.raycastFirst(meshRay(2.2), DoubleSide));
  rest.setX(1, 2);
  rest.needsUpdate = true;
  assert.equal(model.update(), true);
  assert.equal(model.geometry.boundingBox!.max.x, 4);
  assert.deepEqual(Array.from(model.geometry.attributes.normal.array), [0, 0, 1, 0, 0, 1, 0, 0, 1]);
  assert.ok(model.tree.raycastFirst(meshRay(3.4), DoubleSide));
  assert.equal(rest.getX(0), 0);
});
