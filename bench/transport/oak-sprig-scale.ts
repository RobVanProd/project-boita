import { readFile, writeFile } from 'node:fs/promises';
import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { createVegetation } from '../../src/vegetation';
import { layout, VERGE_OAK } from '../../src/world/layout';
const [vectors, output] = process.argv.slice(2);
if (!output) throw Error('Expected blade vectors from compose-station-oak.py and a summary output path');
const samples = JSON.parse(await readFile(vectors, 'utf8')) as number[][][];
const plants = createVegetation(layout);
const object = plants.group.children.find(
  (o) =>
    o instanceof InstancedMesh &&
    o.name === 'Coastal live oak: leaves' &&
    o.count === 1 &&
    Math.abs(o.instanceMatrix.array[14] - VERGE_OAK.z) < 0.001,
) as InstancedMesh;
const matrix = new Matrix4();
object.getMatrixAt(0, matrix);
const geom = object.geometry,
  uv = geom.attributes.uv,
  p = geom.attributes.position;
const lengths: number[] = [];
for (let first = 0; first < p.count; first += 9) {
  const corner = Array.from({ length: 9 }, (_, i) =>
    new Vector3().fromBufferAttribute(p, first + i).applyMatrix4(matrix),
  );
  const tile = Math.round(2 * uv.getX(first)) + 2 * (1 - Math.round(2 * uv.getY(first)));
  function onSheet(u: number, v: number) {
    const x = Math.min(1, Math.floor(2 * u)),
      y = Math.min(1, Math.floor(2 * v));
    const t = 2 * u - x,
      w = 2 * v - y,
      base = y * 3 + x;
    if (t + w <= 1)
      return corner[base]
        .clone()
        .multiplyScalar(1 - t - w)
        .addScaledVector(corner[base + 1], t)
        .addScaledVector(corner[base + 3], w);
    return corner[base + 4]
      .clone()
      .multiplyScalar(t + w - 1)
      .addScaledVector(corner[base + 1], 1 - w)
      .addScaledVector(corner[base + 3], 1 - t);
  }
  for (const [u, v, x, y] of samples[tile]) lengths.push(onSheet(u, v).distanceTo(onSheet(x, y)) * 100);
}
lengths.sort((a, b) => a - b);
const q = (f: number) => lengths[Math.round(f * (lengths.length - 1))];
const summary = {
  projectedBladePlacements: lengths.length,
  shoots: p.count / 9,
  streetTriangles: geom.index!.count / 3,
  bladeSpanCentimetres: { min: q(0), p05: q(0.05), median: q(0.5), p95: q(0.95), max: q(1) },
};
await writeFile(output, JSON.stringify(summary, null, 2) + '\n');
console.log(summary);
plants.dispose?.();
