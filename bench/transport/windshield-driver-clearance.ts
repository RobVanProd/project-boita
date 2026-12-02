/** Conservative signed clearance between the production arms and every curved-pane tangent. */
import { readFile, writeFile } from 'node:fs/promises';
import { Box3, Matrix3, Mesh, MeshStandardMaterial, SkinnedMesh, Texture, Vector3 } from 'three';
import { loadImage } from '@napi-rs/canvas';
import { fitDriverArms } from '../../src/world/driver-arms';
import { instantiateVehicleAsset, prepareVehicleAsset } from '../../src/world/vehicle-asset';
import { windshieldFrame } from '../../src/atmosphere/windshield-reflections';

const output = process.argv[2];
if (!output) throw Error('Pass an output JSON path');
const folder = 'public/assets/vehicles/carconcept/';
const asset = await prepareVehicleAsset({
  basePath: folder,
  gltf: await readFile(folder + 'CarConcept.gltf', 'utf8'),
  loadBuffer: async (f) => Uint8Array.from(await readFile(folder + f)).buffer,
  loadTexture: async (f) =>
    new Texture((await loadImage(await readFile(folder + f))) as unknown as HTMLImageElement),
});
if (asset.state !== 'ready') throw Error(asset.error);
const car = instantiateVehicleAsset()!;
const update = fitDriverArms(car.group, car.steering, new MeshStandardMaterial(), new MeshStandardMaterial());
const arms = car.group.children.filter((o): o is SkinnedMesh => o instanceof SkinnedMesh);
const pane = car.group.getObjectByName('BodyWindshield') as Mesh;
if (!pane || arms.length !== 2) throw Error('Expected production pane and articulated hands');
car.group.updateMatrixWorld(true);
const frame = windshieldFrame(pane.geometry),
  normalMatrix = new Matrix3().getNormalMatrix(pane.matrixWorld);
const outward = frame.normal.applyNormalMatrix(normalMatrix),
  p = pane.geometry.attributes.position,
  n = pane.geometry.attributes.normal,
  index = pane.geometry.index;
const planeBounds: { axis: Vector3; level: number }[] = [];
let maximumTangentAngle = 0;
for (let i = 0; i < (index?.count ?? p.count); i += 3) {
  const tri = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
  const points = tri.map((k) => new Vector3().fromBufferAttribute(p, k).applyMatrix4(pane.matrixWorld));
  for (const k of tri) {
    const axis = new Vector3().fromBufferAttribute(n, k).applyNormalMatrix(normalMatrix);
    if (axis.dot(outward) < 0) axis.negate();
    maximumTangentAngle = Math.max(maximumTangentAngle, axis.angleTo(outward));
    // Bounding the normal and ray origin independently includes every barycentrically interpolated pane sample.
    planeBounds.push({ axis, level: Math.min(...points.map((pos) => axis.dot(pos))) });
  }
}
const bounds = new Box3(),
  v = new Vector3();
const rows = [];
for (let i = 0; i < 33; i++)
  for (const phase of [0, 4.5, 12.75]) {
    const turn = -2.8 + (i * 5.6) / 32;
    car.steering.quaternion.copy(car.steeringRest);
    car.steering.rotateZ(turn);
    update(phase);
    car.group.updateMatrixWorld(true);
    for (const arm of arms) {
      bounds.makeEmpty();
      let pointCount = arm.geometry.attributes.position.count;
      for (let j = 0; j < pointCount; j++)
        bounds.expandByPoint(arm.getVertexPosition(j, v).applyMatrix4(arm.matrixWorld));
      let clearance = Infinity;
      for (const { axis, level } of planeBounds) {
        v.set(
          axis.x >= 0 ? bounds.max.x : bounds.min.x,
          axis.y >= 0 ? bounds.max.y : bounds.min.y,
          axis.z >= 0 ? bounds.max.z : bounds.min.z,
        );
        clearance = Math.min(clearance, level - v.dot(axis));
      }
      rows.push({ turn, phase, arm: arm.name, pointCount, clearance });
    }
  }
const data = {
  source: 'posed production CarConcept and articulated driver',
  panes: planeBounds.length / 3,
  maximumTangentAngleDeg: (maximumTangentAngle * 180) / Math.PI,
  lowestConservativeClearanceM: Math.min(...rows.map((r) => r.clearance)),
  rows,
};
await writeFile(output, JSON.stringify(data, null, 2) + '\n');
console.log(data.panes, data.maximumTangentAngleDeg, data.lowestConservativeClearanceM);
