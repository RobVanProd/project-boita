/** Measure the fitted skin against the actual helm triangles in boat coordinates.
 * Run with node --import tsx. The digit IDs are emitted by build-driver-grip.py.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshStandardMaterial, Triangle, Vector3 } from 'three';
import { createSkipper } from '../../src/water/skipper.ts';
import { helmWheel } from '../../src/water/helm-wheel.ts';
import grip from '../../src/world/driver-grip.json' with { type: 'json' };

const [labelsFile, output] = process.argv.slice(2);
if (!output) throw Error('Supply the MakeHuman digit labels and output JSON path.');
const labels = JSON.parse(readFileSync(labelsFile, 'utf8'));
if (labels.length !== grip.blend.length || labels.some((n) => !Number.isInteger(n) || n < 0 || n > 5))
  throw Error('Unexpected digit labels');
const hands = createSkipper().group.getObjectByName('Skipper forearms and hands on the helm');
const skin = hands.geometry.attributes.position;
const wheel = helmWheel(new MeshStandardMaterial()),
  positions = wheel.geometry.attributes.position,
  index = wheel.geometry.index;
const triangles = [];
for (let j = 0; j < index.count; j += 3) {
  const vertex = (i) => new Vector3().fromBufferAttribute(positions, index.getX(i));
  triangles.push(new Triangle(vertex(j), vertex(j + 1), vertex(j + 2)));
}
wheel.updateMatrixWorld(true);
const inverse = wheel.matrixWorld.clone().invert(),
  nearest = new Vector3(),
  direction = new Vector3(),
  normal = new Vector3();
function clearance(point) {
  let squared = Infinity,
    sign = 1;
  for (const triangle of triangles) {
    triangle.closestPointToPoint(point, nearest);
    const distance = nearest.distanceToSquared(point);
    if (distance < squared) {
      squared = distance;
      sign = Math.sign(direction.copy(point).sub(nearest).dot(triangle.getNormal(normal))) || 1;
    }
  }
  return 1000 * Math.sqrt(squared) * sign;
}
const report = {};
for (const [side, name] of ['left', 'right'].entries()) {
  const points = Array.from({ length: labels.length }, (_, i) =>
    new Vector3().fromBufferAttribute(skin, side * labels.length + i).applyMatrix4(inverse),
  );
  const digits = Array.from({ length: 5 }, () => ({
    closestVertex: null,
    minimumMm: Infinity,
    vertices: 0,
    penetratingVertices: 0,
  }));
  for (let i = 0; i < points.length; i++) {
    if (!labels[i]) continue;
    const value = clearance(points[i]),
      digit = digits[labels[i] - 1];
    digit.vertices++;
    if (value < 0) digit.penetratingVertices++;
    if (value < digit.minimumMm) {
      digit.minimumMm = value;
      digit.closestVertex = i;
    }
  }
  let minimumMm = Infinity,
    triangleCentroids = 0,
    penetratingCentroids = 0;
  const centre = new Vector3();
  for (let j = 0; j < grip.indices.length; j += 3) {
    const [a, b, c] = grip.indices.slice(j, j + 3);
    if (!labels[a] || !labels[b] || !labels[c]) continue;
    const value = clearance(
      centre
        .copy(points[a])
        .add(points[b])
        .add(points[c])
        .multiplyScalar(1 / 3),
    );
    triangleCentroids++;
    minimumMm = Math.min(minimumMm, value);
    if (value < 0) penetratingCentroids++;
  }
  report[name] = { digits, triangleCentroids, minimumCentroidMm: minimumMm, penetratingCentroids };
}
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
