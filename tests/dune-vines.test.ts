import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { buildDuneVines } from '../src/vegetation/dune-vines';
import { scatterGrass } from '../src/vegetation/grass';
import { bankGround } from '../src/world/bank-ground';
import { footpathDistance } from '../src/world/footpath';
import { layout } from '../src/world/layout';
import { buildCoastalTerrain } from '../src/world/terrain-grid';

test('trailing dune plants follow the rendered sand with clear access to the shore', () => {
  const terrain = buildCoastalTerrain(layout);
  const ground = bankGround(terrain, {left: -24, right: 32, near: -161, far: 160});
  const vines = buildDuneVines(layout, ground);
  const edgeA = new Vector3(), edgeB = new Vector3(), vertex = new Vector3();
  const nearRoots = new Set<string>();
  try {
    assert.ok(vines.strips.length >= 8);
    assert.ok(vines.roots.length > 1000);
    for (const {x, y, z} of vines.roots) {
      assert.equal(y, ground(x, z));
      const setback = layout.shoreX(z) - x;
      assert.ok(setback >= 5.56 && setback <= 16.6);
      assert.ok(footpathDistance(x, z) >= 1.03);
      nearRoots.add(`${Math.floor(x)},${Math.floor(z)}`);
    }
    for (const {centre, geometry} of vines.strips) {
      const positions = geometry.getAttribute('position');
      const bend = geometry.getAttribute('bend');
      const faces = geometry.getIndex()!;
      assert.ok(geometry.boundingBox && geometry.boundingSphere);
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i);
        const distance = vertex.y - ground(vertex.x, vertex.z + centre);
        assert.ok(Number.isFinite(distance));
        assert.ok(distance >= -.014 && distance <= .15);
        assert.ok(footpathDistance(vertex.x, vertex.z + centre) > .79);
        const flex = bend.getX(i);
        assert.ok(flex >= 0 && flex <= .671);
      }
      for (let i = 0; i < faces.count; i += 3) {
        const ids = [faces.getX(i), faces.getX(i + 1), faces.getX(i + 2)];
        assert.ok(ids.every(id => id >= 0 && id < positions.count));
        vertex.fromBufferAttribute(positions, ids[0]);
        edgeA.fromBufferAttribute(positions, ids[1]).sub(vertex);
        edgeB.fromBufferAttribute(positions, ids[2]).sub(vertex);
        assert.ok(edgeA.cross(edgeB).lengthSq() > 1e-16);
        if (ids.every(id => bend.getX(id) >= .32 - 1e-6)) assert.ok(edgeA.y > 0);
      }
    }
    assert.ok(nearRoots.size > 300);
    const dune = scatterGrass(layout, 'dune');
    const removed = dune.filter(({x,z}) => vines.shadesClump(x,z));
    assert.ok(removed.length > 850 && removed.length < 1800);
    assert.ok(removed.every(({x, z}) => footpathDistance(x, z) > .60));
  } finally {
    for (const mesh of terrain) mesh.dispose();
    for (const strip of vines.strips) strip.geometry.dispose();
  }
});
