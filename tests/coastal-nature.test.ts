import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, Mesh, Ray, Vector3 } from 'three';
import { createWater } from '../src/water';
import { boatPosition, sampleWaveHeight } from '../src/water/waves';
import { layout } from '../src/world/layout';
import { makeCabbagePalm, makePalm } from '../src/vegetation/species';
import { footpathDistance, PATH_START_X, PATH_START_Z } from '../src/world/footpath';
import { grassCanGrow, scatterGrass } from '../src/vegetation/grass';
import { validateGeometry } from '../src/tools/validation';

test('atlas palm fronds retain crown length and droop with fewer submitted triangles', () => {
  const fine = makePalm(500), fronds = makePalm(500, false, {texturedFronds: true});
  try {
    assert.deepEqual(validateGeometry(fronds.leaves), []);
    assert.ok(fronds.leaves.index!.count < fine.leaves.index!.count * .27);
    const bounds = fronds.leaves.boundingBox!;
    assert.ok(bounds.max.y > fronds.height + 1.6 && bounds.min.y < fronds.height - 2);
    assert.ok(bounds.max.x - bounds.min.x > 7.3);
  } finally {
    for (const palm of [fine, fronds]) { palm.leaves.dispose(); palm.bark.dispose(); }
  }
});

test('the wake clears actual ocean triangles along the moving launch trail', () => {
  const water = createWater(layout);
  try {
    const ocean = water.group.getObjectByName('Continuous analytic coastal surface') as Mesh;
    const grid = ocean.geometry.getAttribute('position') as BufferAttribute;
    const wake = water.group.getObjectByName('World-space wake 0') as Mesh;
    const foam = wake.geometry.getAttribute('position') as BufferAttribute;
    let stride = 1;
    while (grid.getZ(stride) === grid.getZ(0)) stride++;
    const rows = grid.count / stride;
    const ray = new Ray(new Vector3(), new Vector3(0, -1, 0)), hit = new Vector3();
    for (const time of [11, 42, 43.3]) {
      water.update({time, delta: .016, wind: 1.3, weather: 'noon', wetness: 0, sunDirection: new Vector3(0, 1, 0)});
      const vertex = (index: number) => {
        const p = new Vector3().fromBufferAttribute(grid, index);
        p.y = sampleWaveHeight(p.x, p.z, time, 1.3); return p;
      };
      for (let k = 1; k < foam.count; k += 11) {
        const x = foam.getX(k), z = foam.getZ(k);
        let col = 0, row = 0;
        while (col + 1 < stride && grid.getX(col + 1) < x) col++;
        while (row + 1 < rows && grid.getZ((row + 1) * stride) < z) row++;
        const a = row * stride + col;
        const points = [vertex(a), vertex(a + stride), vertex(a + 1), vertex(a + stride + 1)];
        ray.origin.set(x, 5, z);
        const intersection = ray.intersectTriangle(points[0], points[1], points[2], false, hit)
          ?? ray.intersectTriangle(points[2], points[1], points[3], false, hit);
        assert.ok(intersection && Math.abs(foam.getY(k) - intersection.y - .026) < .0001);
      }
    }
  } finally { water.dispose?.(); }
});

test('the planted verge keeps the walkable shortcut open and supports the Sabal crown', () => {
  assert.ok(!grassCanGrow(layout, PATH_START_X, PATH_START_Z));
  for (const layer of ['meadow', 'dune'] as const) {
    const planted = scatterGrass(layout, layer);
    assert.ok(planted.every(p => footpathDistance(p.x, p.z) >= .49));
    assert.ok(planted.some(p => footpathDistance(p.x, p.z) < 1.15), 'keep grass at the worn margin');
  }
  const palm = makeCabbagePalm(1373);
  try {
    assert.deepEqual(validateGeometry(palm.bark), []);
    assert.deepEqual(validateGeometry(palm.leaves), []);
    assert.ok(palm.height > 5 && palm.height < 7);
  } finally { palm.bark.dispose(); palm.leaves.dispose(); }
});

test('the launch carries cruise speed through the sandbank view and eases in turns', () => {
  const cruise = boatPosition(42), turn = boatPosition(42 + Math.PI / (2 * .092));
  assert.ok(cruise.speed > 6 && turn.speed < cruise.speed * .5);
  assert.ok(turn.turnRate > cruise.turnRate);
});

test('roadside turf meets the walk in ordinary sections and stays below both pedestrian crossings', () => {
  const verge = (z:number) => layout.heightAt(layout.roadX(z) + 6.4,z);
  for (const z of [-62,-37,0,24,89]) {
    assert.ok(verge(z)>2.74 && verge(z)<2.80);
    assert.equal(layout.heightAt(layout.roadX(z)+3.9,z),2.65);
  }
  for (const z of [PATH_START_Z,75]) assert.equal(verge(z),2.65);
});
