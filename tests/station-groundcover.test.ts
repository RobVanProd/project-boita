import { stationSurroundings } from '../src/vegetation/station-surroundings';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster } from 'three';
import { layout } from '../src/world/layout';
import { buildTerrainTiles } from '../src/world/terrain-grid';
import { ROOTED_VERGE, buildStationTurf, stationCover } from '../src/world/station-groundcover';

test('roadside growth follows the graded bank, with fixed nodes and overlapping low leaves across ten metres', () => {
  const terrain = buildTerrainTiles(layout, 520, 660, 400, 400, -8, 0);
  const { geometry, roots } = buildStationTurf(layout, terrain);
  const material = new MeshBasicMaterial({side: DoubleSide});
  const ground = terrain.map(g => new Mesh(g, material));
  const ray = new Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const metres = new Array<number>(10).fill(0);
  let squareNodes = 0;
  for (const [i, [x,y,z]] of roots.entries()) {
    const offset = x - layout.roadX(z);
    assert.ok(offset >= ROOTED_VERGE.sidewalk + .035 && z >= ROOTED_VERGE.start && z <= ROOTED_VERGE.end);
    metres[Math.floor(z - ROOTED_VERGE.start)]++;
    if (offset >= 6.46 && offset < 7.46 && z >= -23.3 && z < -22.3) squareNodes++;
    if (i % 307 === 0) {
      ray.ray.origin.set(x, 5, z);
      const hit = ray.intersectObjects(ground)[0];
      assert.ok(hit && Math.abs(y - hit.point.y - .0008) < .00001, 'node must rest on its rendered terrain triangle');
    }
  }
  assert.ok(squareNodes > 400 && squareNodes < 800);
  assert.ok(metres.every(count => count > 350));
  const bend = geometry.getAttribute('bend');
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i += 1237) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    ray.ray.origin.set(x, 5, z);
    const hit = ray.intersectObjects(ground)[0];
    assert.ok(hit && y - hit.point.y < .048 && y - hit.point.y > -.001);
    assert.ok(bend.getX(i) <= .116 && bend.getX(i) >= 0);
  }
  assert.ok(geometry.userData.blades > 22000 && geometry.index!.count / 3 < 240000);
  terrain.forEach(g => g.dispose());
  geometry.dispose();
  material.dispose();
});

test('the turf mask fades outside the station, exposes the worn seam and follows canopy shade', () => {
  const {sidewalk} = ROOTED_VERGE;
  const sample = (z: number, distance: number) => stationCover(layout, layout.roadX(z) + sidewalk + distance, z);
  assert.equal(sample(-27.1, 1).extent, 0);
  assert.equal(sample(-16.5, 1).extent, 0);
  assert.equal(sample(-22.7, -.05).extent, 0);
  assert.equal(sample(-22.7, 2.3).extent, 0);
  assert.ok(sample(-21.68, .04).cover < .05 && sample(-21.68, .75).cover > .8);
  assert.ok(sample(-25.2, 1).shade > sample(-19, 1).shade + .3);
  assert.ok(sample(-19, 1).cover > sample(-25.2, 1).cover);
});

test('intermediate runners stay rooted outside continuous near cover at a lower triangle density', () => {
  const terrain = buildTerrainTiles(layout, 520, 660, 400, 400, -8, 0);
  const margin = stationSurroundings(layout,terrain);
  const sites = [...margin.strips.values()].flat();
  const trianglesPerRunner = margin.geometry.index!.count / 3;
  assert.ok(sites.length > 500 && sites.length*trianglesPerRunner < 100000);
  for(const site of sites){
    assert.ok(stationCover(layout,site.x,site.z).extent < 1);
    assert.ok(Number.isFinite(margin.ground(site.x,site.z)));
    assert.ok(site.x-layout.roadX(site.z)>ROOTED_VERGE.sidewalk);
  }
  assert.ok(sites.some(p=>p.z<ROOTED_VERGE.start-3));
  assert.ok(sites.some(p=>p.z>ROOTED_VERGE.end+3));
  margin.geometry.dispose();terrain.forEach(g=>g.dispose());
});
