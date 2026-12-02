import { layout } from '../../src/world/layout';
import { buildTerrainTiles } from '../../src/world/terrain-grid';
import { buildStationTurf, ROOTED_VERGE } from '../../src/world/station-groundcover';

const terrain = buildTerrainTiles(layout, 520, 660, 400, 400, -8, 0);
const started = performance.now();
const { geometry, roots } = buildStationTurf(layout, terrain);
const constructionMs = performance.now() - started;
const position = geometry.getAttribute('position'), index = geometry.index!;
const pixelsPerMetre = 256, side = 6.46;
const startZ = ROOTED_VERGE.start, height = 10 * pixelsPerMetre;
const coverage = new Uint8Array(pixelsPerMetre * height);

// Top-down union of the actual stem and leaf triangles, sampled once at each
// cell centre. Report the geometric footprint independently of texture alpha or lighting.
const projection = Array.from({length: position.count}, (_, i) => {
  const z = position.getZ(i);
  return [(position.getX(i) - layout.roadX(z) - side) * pixelsPerMetre, (z - startZ) * pixelsPerMetre];
});
for (let i = 0; i < index.count; i += 3) {
  const a = projection[index.getX(i)], b = projection[index.getX(i+1)], c = projection[index.getX(i+2)];
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const x1 = Math.min(pixelsPerMetre-1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const z0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const z1 = Math.min(height-1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const det = (b[0]-a[0]) * (c[1]-a[1]) - (b[1]-a[1]) * (c[0]-a[0]);
  if (Math.abs(det) < 1e-5) continue;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    const dx = x+.5-a[0], dz = z+.5-a[1];
    const u = (dx*(c[1]-a[1]) - dz*(c[0]-a[0])) / det;
    const v = ((b[0]-a[0])*dz - (b[1]-a[1])*dx) / det;
    if (u >= 0 && v >= 0 && u+v <= 1) coverage[z*pixelsPerMetre+x] = 1;
  }
}

function square(zStart: number) {
  const start = Math.round((zStart-startZ)*pixelsPerMetre)*pixelsPerMetre;
  const samples = coverage.subarray(start, start + pixelsPerMetre**2);
  const nodes = roots.filter(([x,,z]) => z >= zStart && z < zStart+1 && x-layout.roadX(z) >= side && x-layout.roadX(z) < side+1);
  const distinct = new Set(nodes.map(([x,,z]) => x+','+z));
  return {zStart, nodes: nodes.length, distinctPositions: distinct.size, projectedFraction: samples.reduce((sum, cell) => sum+cell, 0)/samples.length};
}
console.log(JSON.stringify({
  constructionMs, ...geometry.userData, vertices: position.count, triangles: index.count/3,
  station: ROOTED_VERGE, sampleSide: side, squareMetre: square(-23.3),
  successiveMetres: Array.from({length:10}, (_, i) => square(startZ+i)),
}, null, 2));
