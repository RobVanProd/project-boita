import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { layout } from '../src/world/layout';
import { scatterGrass, partitionGrassCells, GRASS_CELL_SIZE } from '../src/vegetation/grass';
import { createVegetation } from '../src/vegetation';
import { makeGrass } from '../src/vegetation/species';
import { forecourtFilletEdge } from '../src/world/pavement';

test('dense verges preserve the actual road, lot, marina access and shoreline clearances', () => {
  const meadow = scatterGrass(layout, 'meadow'), dune = scatterGrass(layout, 'dune');
  assert.ok(meadow.length >= 100000 && dune.length >= 12000);
  assert.deepEqual(meadow.slice(0, 100), scatterGrass(layout, 'meadow').slice(0, 100));
  let roadside = 0, lotMargin = 0;
  for (const p of [...meadow, ...dune]) {
    const offset = p.x - layout.roadX(p.z);
    if (Math.abs(p.z) < 124) assert.ok(Math.abs(offset) > 4.225, 'roots cannot occupy the carriageway');
    assert.ok(!(p.x > -71 && p.x < layout.roadX(p.z) - 4.19 && p.z > -54 && p.z < 10), 'roots cannot occupy curved parking pavement');
    const corner = forecourtFilletEdge(layout, p.z);
    if (corner) assert.ok(p.x < corner.outerX || p.x > corner.innerX, 'roots cannot occupy the shared forecourt corner geometry');
    assert.ok(!(p.z > -70 && p.z < 106 && offset > 4.595 && offset < 6.245), 'roots cannot occupy the sidewalk');
    assert.ok(!(Math.abs(p.z - 75) < 2.7 && p.x > layout.roadX(75) + 4.22 && p.x < layout.shoreX(75) + 1.8), 'roots cannot occupy the launch ramp');
    assert.ok(p.x < layout.shoreX(p.z) - 5.15 && layout.heightAt(p.x, p.z) > .25);
    for (const sign of [-1, 1]) assert.ok(Math.hypot(p.x - layout.roadX(sign * 155), p.z - sign * 155) > 8.85, 'turnaround pavement must remain clear');
    if (Math.abs(p.z) < 124 && Math.abs(offset) < 11) roadside++;
    if (p.x > -75 && p.x < -71.4 && p.z > -54 && p.z < 10) lotMargin++;
  }
  assert.ok(roadside > 45000, 'new density must reach the visible road margin');
  assert.ok(lotMargin > 8000, 'the lot edge needs real ground cover, not distant filler');
});

test('64 metre grass cells keep every instance and supply independently cullable bounds', () => {
  const placements = scatterGrass(layout, 'meadow'), cells = partitionGrassCells(placements);
  assert.ok(cells.length > 15);
  assert.equal(cells.reduce((sum, cell) => sum + cell.placements.length, 0), placements.length);
  assert.equal(new Set(cells.flatMap(cell => cell.placements)).size, placements.length);
  for (const cell of cells) for (const p of cell.placements) {
    assert.ok(p.x >= cell.x * GRASS_CELL_SIZE && p.x < (cell.x + 1) * GRASS_CELL_SIZE);
    assert.ok(p.z >= cell.z * GRASS_CELL_SIZE && p.z < (cell.z + 1) * GRASS_CELL_SIZE);
  }
  const vegetation = createVegetation(layout);
  try {
    const camera = new PerspectiveCamera(52, 16 / 9, .1, 110);
    camera.position.set(-33, 4.5, -70); camera.lookAt(-34, 3, -125); camera.updateMatrixWorld();
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const grass = vegetation.group.children.filter(object => object.userData.grassCell);
    let visible = 0;
    for (const object of grass) {
      const bounds = (object as import('three').InstancedMesh).boundingBox as Box3;
      const size = bounds.getSize(new Vector3());
      assert.ok(size.x < 68 && size.z < 68, 'a batch must not span the full meadow');
      if (frustum.intersectsObject(object)) visible++;
    }
    assert.ok(visible > 0 && visible < grass.length / 2, 'ordinary view must reject distant grass cells');
  } finally { vegetation.dispose?.(); }
});

test('grass coverage comes from more narrow blades instead of enlarged leaf geometry', () => {
  for (const tall of [false, true]) {
    const geometry = makeGrass(193, tall), positions = geometry.getAttribute('position');
    try {
      for (let i = 0; i < positions.count; i += tall ? 7 : 5) {
        const left = new Vector3().fromBufferAttribute(positions, i + 2), right = new Vector3().fromBufferAttribute(positions, i + 3);
        const width = left.distanceTo(right);
        assert.ok(width >= .0099 && width <= .0191, `blade width ${width}m must stay physically small`);
        assert.equal(positions.getY(i), 0); assert.equal(positions.getY(i + 1), 0);
        if (tall) {
          const base = new Vector3().fromBufferAttribute(positions, i)
            .lerp(new Vector3().fromBufferAttribute(positions, i + 1), .5);
          const mid = left.clone().lerp(right, .5).sub(base);
          const tip = new Vector3().fromBufferAttribute(positions, i + 6).sub(base);
          assert.ok(mid.cross(tip).length() > .001, 'dune blades should bend rather than run in a straight line');
        }
      }
      if (tall) assert.equal(geometry.getIndex()!.count / 3, 30);
    } finally { geometry.dispose(); }
  }
});
