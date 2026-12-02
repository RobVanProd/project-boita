import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from 'three';
import { createTrafficReflectionDonor } from '../src/atmosphere/traffic-reflection-donor';

test('a reflected driver uses each live bone pose and the source bind transform', () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute([0,0,0,0, 1,0,0,0], 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute([1,0,0,0, 1,0,0,0], 4));
  const source = new SkinnedMesh(geometry, new MeshBasicMaterial());
  const shoulder = new Bone(), hand = new Bone(), street = new Group();
  hand.position.y = .4;
  street.add(source); source.add(shoulder); shoulder.add(hand);
  source.position.set(.5, 2, -6); street.updateMatrixWorld(true);
  source.bind(new Skeleton([shoulder, hand]));
  const mirror = new Group(), donor = createTrafficReflectionDonor(source);
  mirror.add(donor);
  assert.ok(donor instanceof SkinnedMesh);
  assert.equal(donor.skeleton, source.skeleton);
  assert.deepEqual(donor.bindMatrix.elements, source.bindMatrix.elements);
  assert.equal(donor.frustumCulled, false);
  const poses = [];
  for (const rotation of [.12, 1.2]) {
    hand.rotation.z = rotation; street.position.z += 1; street.updateMatrixWorld(true);
    donor.matrix.copy(source.matrixWorld); donor.matrixWorldNeedsUpdate = true;
    mirror.updateMatrixWorld(true);
    const original = source.getVertexPosition(1, new Vector3()).applyMatrix4(source.matrixWorld);
    const reflected = donor.getVertexPosition(1, new Vector3()).applyMatrix4(donor.matrixWorld);
    assert.ok(original.distanceTo(reflected) < 1e-6); poses.push(reflected);
  }
  assert.ok(Math.abs(poses[0].x - poses[1].x) > .2);
  assert.equal(shoulder.parent, source);
});
