import { readFileSync, writeFileSync } from 'node:fs';
import { DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { buildDuneVines } from '../../src/vegetation/dune-vines';
import { bankGround } from '../../src/world/bank-ground';
import { layout } from '../../src/world/layout';
import { buildCoastalTerrain } from '../../src/world/terrain-grid';

const [capture, output] = process.argv.slice(2);
if (!capture || !output) throw Error('Supply the registered daylight receipt and an output file');
const receipt = JSON.parse(readFileSync(capture, 'utf8'));
const daylight = receipt.poses['vine-patch-noon'];
if (!daylight || daylight.diagnostics.weather !== 'noon' || daylight.diagnostics.time !== 42) {
  throw Error('The daylight ground camera does not match the contact test');
}
const sun = new Vector3(...(daylight.sun as [number, number, number])).normalize();
const terrain = buildCoastalTerrain(layout);
const ground = bankGround(terrain, {left: -180, right: 52, near: -192, far: 192});
const vines = buildDuneVines(layout, ground);
const minX = 9, minZ = 38, width = 120, height = 110, step = .05;
const contactDistance = .50, sampleCount = 64;
const strips = vines.strips.filter(({centre, geometry}) => {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  return box.max.z + centre >= minZ - contactDistance && box.min.z + centre <= minZ + height * step + contactDistance
    && box.max.x >= minX - contactDistance && box.min.x <= minX + width * step + contactDistance;
}).map(({centre, geometry}) => ({centre, bvh: new MeshBVH(geometry, {indirect: true})}));
if (!strips.length) throw Error('No authored vines reach the registered contact test');

const sequence = Array.from({length: sampleCount}, (_, i) => {
  const y = Math.sqrt(1 - (i + .5) / sampleCount);
  const radius = Math.sqrt(1 - y * y), angle = i * Math.PI * (3 - Math.sqrt(5));
  return new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
});
const normal = new Vector3(), tangent = new Vector3(), bitangent = new Vector3(), direction = new Vector3();
const ray = new Ray();
const vertical = new Vector3(0, 0, 1);
function hits(x: number, y: number, z: number, bearing: Vector3) {
  ray.direction.copy(bearing);
  return strips.some(({centre, bvh}) => {
    ray.origin.set(x, y, z-centre);
    return bvh.raycastFirst(ray, DoubleSide, 0, contactDistance) !== null;
  });
}

const affectedBySky = [], maskedSunCentres = [];
for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
  const x = minX + (column + .5) * step, z = minZ + (row + .5) * step;
  const y = ground(x, z) + .002;
  normal.set((ground(x-.025,z) - ground(x+.025,z))/.05, 1, (ground(x,z-.025) - ground(x,z+.025))/.05).normalize();
  tangent.crossVectors(normal, vertical).normalize();
  bitangent.crossVectors(tangent, normal);
  maskedSunCentres.push(Number(hits(x, y, z, sun)));
  let occluded = 0;
  for (const {x: u, y: v, z: w} of sequence) {
    direction.copy(normal).multiplyScalar(v).addScaledVector(tangent, u).addScaledVector(bitangent, w);
    if (hits(x, y, z, direction)) occluded++;
  }
  affectedBySky.push(occluded);
}
const report = {
  image: {bundle: receipt.bundle, frame: daylight.sha256, sun: sun.toArray()},
  grid: {minX, minZ, width, height, step, sampleCount, contactDistance},
  summary: {
    sampledAreaM2: +(width * height * step ** 2).toFixed(3),
    areaSkyBlockedAtLeast10PercentM2: +(affectedBySky.filter(n => n >= .10 * sampleCount).length * step ** 2).toFixed(3),
    areaSkyBlockedAtLeast25PercentM2: +(affectedBySky.filter(n => n >= .25 * sampleCount).length * step ** 2).toFixed(3),
    highestSkyOcclusion: Math.max(...affectedBySky)/sampleCount,
    areaBlockedAtSunCentreM2: +(maskedSunCentres.filter(Boolean).length * step ** 2).toFixed(3),
  },
  // Visibility is geometry-only. Leaf transmission and sky/sun colour are excluded.
  affectedBySky, maskedSunCentres,
};
writeFileSync(output, JSON.stringify(report) + '\n');
console.log(report.summary);
