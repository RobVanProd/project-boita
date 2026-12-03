/** CPU-only check of which submitted launch parts require the V3 frustum override. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Frustum, Matrix4, Mesh, PerspectiveCamera, Sphere, Texture, TextureLoader, Vector3, WebGPUCoordinateSystem } from "three";
import { WEATHER } from "../../../src/atmosphere/environment.ts";
import { trackBoatCamera } from "../../../src/core/camera-rigs.ts";
import { renderWithUnculledMeshes } from "../../../src/renderer/launch-readiness.ts";
import { CAMERA_PRESETS, BENCHMARK_SETTINGS } from "../../../src/tools/presets.ts";
import { createWater } from "../../../src/water/index.ts";
import { prepareDriverScan } from "../../../src/world/driver-scan.ts";
import { layout } from "../../../src/world/layout.ts";

// Geometry uses the production scan. Its texture pixels have no effect on bounds.
TextureLoader.prototype.load = function (_url, done) {
  const placeholder = new Texture();
  if (done) queueMicrotask(() => done(placeholder));
  return placeholder;
};
const head = await readFile("public/assets/driver/LeePerrySmith.glb");
await prepareDriverScan(Uint8Array.from(head).buffer);
const water = createWater(layout);
const preset = CAMERA_PRESETS.find(p => p.id === "V3");
const {timeSeconds, output} = BENCHMARK_SETTINGS;
water.update({time: timeSeconds, delta: 0, weather: "sunset", wind: WEATHER.sunset.wind,
  wetness: 0, sunDirection: new Vector3(...WEATHER.sunset.sun).normalize()});
water.group.updateMatrixWorld(true);

const camera = new PerspectiveCamera(preset.fov, output.width / output.height, preset.near, preset.far);
camera.coordinateSystem = WebGPUCoordinateSystem;
const pose = trackBoatCamera(timeSeconds, preset.position, preset.target);
camera.position.copy(pose.position);
camera.lookAt(pose.target);
camera.updateProjectionMatrix();
camera.updateMatrixWorld(true);
const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
const frustum = new Frustum().setFromProjectionMatrix(clip, WebGPUCoordinateSystem);
const rows = [];
water.launch.traverseVisible(part => {
  if (!(part instanceof Mesh) || !part.frustumCulled) return;
  const g = part.geometry;
  if (g.boundingSphere === null) g.computeBoundingSphere();
  const sphere = new Sphere().copy(g.boundingSphere).applyMatrix4(part.matrixWorld);
  const margin = Math.min(...frustum.planes.map(p => p.distanceToPoint(sphere.center) - sphere.radius));
  rows.push({name: part.name, materials: [part.material].flat().map(m => m.name || m.type),
    ordinaryVisible: frustum.intersectsObject(part), insideMarginMetres: Number(margin.toFixed(3))});
});
const changed = renderWithUnculledMeshes(water.launch, () => {}, () => {});
assert.equal(changed, rows.length);
assert.ok(water.launch.getObjectByName("Skipper photographic head"));
console.log(JSON.stringify({input: {preset: preset.id, weather: "sunset", timeSeconds,
  output, position: pose.position.toArray(), target: pose.target.toArray()}, overrideMeshCount: changed,
  ordinaryVisible: rows.filter(r => r.ordinaryVisible).length,
  fullyInside: rows.filter(r => r.insideMarginMetres > 0).length, rows}, null, 2));
water.dispose?.();
