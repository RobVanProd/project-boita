import test from 'node:test';
import assert from 'node:assert/strict';
import { createWakeFootprint } from '../src/water/wake-footprint';
import { boatPosition } from '../src/water/waves';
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

test('propeller foam follows the stern, clears its window and survives a backwards seek', () => {
  const wake = createWakeFootprint();
  try {
    wake.update(42, 1);
    const data = wake.map.image.data as Uint8Array;
    const width = wake.map.image.width;
    const spacing = wake.extent / width;
    const launch = boatPosition(42);
    const x = launch.x - 3.1 * Math.sin(launch.heading);
    const z = launch.z - 3.1 * Math.cos(launch.heading);
    const texel = (px:number, pz:number) => 2 * (Math.floor((pz-wake.origin.y)/spacing)*width + Math.floor((px-wake.origin.x)/spacing));
    assert.ok(data[texel(x,z)] > 95 && data[texel(x,z)+1] > 105, 'fresh wash belongs at the stern');
    const original = data.slice(), origin = wake.origin.clone();
    for (const seconds of [54, 77, 260]) {
      wake.update(seconds, 1.5);
      for (let i=0; i<width; i++) {
        for (const edge of [i, (width-1)*width+i, i*width, i*width+width-1]) {
          assert.equal(data[2*edge] + data[2*edge+1], 0, 'wake clipped by its moving boundary');
        }
      }
    }
    wake.update(42, 1);
    assert.deepEqual(data, original);
    assert.deepEqual(wake.origin.toArray(), origin.toArray());
  } finally { wake.map.dispose(); }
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
