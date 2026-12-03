import { writeFileSync } from 'node:fs';
import { buildDuneVines } from '../../src/vegetation/dune-vines';
import { scatterGrass } from '../../src/vegetation/grass';
import { makeGrass } from '../../src/vegetation/species';
import { bankGround } from '../../src/world/bank-ground';
import { layout } from '../../src/world/layout';
import { buildCoastalTerrain } from '../../src/world/terrain-grid';

const output = process.argv[2];
if (!output) throw new Error('Supply a JSON output path');
const terrain = buildCoastalTerrain(layout);
const ground = bankGround(terrain, {left: -180, right: 52, near: -192, far: 192});
const vines = buildDuneVines(layout, ground);
const stock = scatterGrass(layout, 'dune');
const removed = stock.filter(({x,z}) => vines.shadesClump(x,z)).length;
const grass = makeGrass(194, true);
const grassTriangles = grass.getIndex()!.count / 3;
const occupied = new Map<string, number>();
for (const {x,z} of vines.roots) {
  const key = `${Math.floor(x)},${Math.floor(z)}`;
  occupied.set(key, (occupied.get(key) ?? 0) + 1);
}
let vineTriangles = 0;
let bladeProjectedArea = 0;
let vineVertexCount = 0;
for (const {geometry} of vines.strips) {
  const position = geometry.getAttribute('position');
  const bending = geometry.getAttribute('bend');
  const faces = geometry.getIndex()!;
  vineTriangles += faces.count / 3;
  vineVertexCount += position.count;
  for (let i = 0; i < faces.count; i += 3) {
    const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2);
    if (bending.getX(a) < .319 || bending.getX(b) < .319 || bending.getX(c) < .319) continue;
    const dx = position.getX(b) - position.getX(a), dz = position.getZ(b) - position.getZ(a);
    const ex = position.getX(c) - position.getX(a), ez = position.getZ(c) - position.getZ(a);
    bladeProjectedArea += Math.abs(dx * ez - dz * ex) / 2;
  }
  geometry.dispose();
}
const result = {
  seed: layout.seed,
  rootNodes: vines.roots.length,
  oneMetreCellsWithNodes: occupied.size,
  mostNodesInOneMetreCell: Math.max(...occupied.values()),
  bladesProjectedSquareMetresBeforeOverlap: bladeProjectedArea,
  addedDrawCells: vines.strips.length,
  vineTriangles,
  vineVertexCount,
  authoredDuneGrassClumps: stock.length,
  clumpsRemovedByVinesBeforeOtherRuntimeFilters: removed,
  originalTrianglesPerClump: grassTriangles,
  netDuneTrianglesBeforeDistanceThinning: vineTriangles - removed * grassTriangles,
};
writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
for (const tile of terrain) tile.dispose();
grass.dispose();
console.log(result);
