import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { createCanvas, ImageData } from "@napi-rs/canvas";
import {
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  PerspectiveCamera,
  Raycaster,
  Box3,
} from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { PNG } from "pngjs";
import { layout } from "../../src/world/layout";
import { createWater } from "../../src/water/index.ts";
import { sampleWaveHeight, boatPosition } from "../../src/water/waves";
import { CAMERA_PRESETS } from "../../src/tools/presets";
import { trackBoatCamera } from "../../src/core/camera-rigs";
import { WEATHER } from "../../src/atmosphere/environment";
import skies from "../../assets/skies.json" with { type: "json" };
const [photos, output, source = "a19b48db1658acc425d250a2ed07782da2405a7d", experiment] = process.argv.slice(2);
if (experiment && experiment !== "--finite-sun") throw Error(`Unknown experiment ${experiment}`);
if (!photos || !output)
  throw Error("Supply the native matrix directory and an output directory");
mkdirSync(output, { recursive: true });
Object.defineProperty(globalThis, "document", {
  value: { createElement: () => createCanvas(8, 8) },
});
Object.defineProperty(globalThis, "ImageData", { value: ImageData });
TextureLoader.prototype.load = function () {
  return new Texture();
};
const v3 = CAMERA_PRESETS.find((p) => p.id === "V3");
const t = 42,
  width = 1920,
  height = 1080;
const camera = new PerspectiveCamera(v3.fov, width / height, v3.near, v3.far);
const pose = trackBoatCamera(t, v3.position, v3.target);
camera.position.copy(pose.position);
camera.lookAt(pose.target);
camera.updateMatrixWorld();
const ray = new Raycaster(),
  shadow = new Raycaster();
ray.firstHitOnly = shadow.firstHitOnly = true;
const screen = new Vector2();
const report = {
  source,
  width,
  height,
  camera: v3,
  time: t,
  boatPath: boatPosition(t),
  conditions: {},
};
const sha = (b) => createHash("sha256").update(b).digest("hex");

// NASA Sun Fact Sheet. 1919 arcseconds is the apparent diameter at 1 AU.
const sunHalfAngle = (1919 / 2) * Math.PI / (180 * 3600);
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
function solarDirections(sun, count, phase) {
  const right = new Vector3().crossVectors(sun, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, sun).normalize();
  return Array.from({ length: count }, (_, i) => {
    const radius = Math.tan(sunHalfAngle) * Math.sqrt((i + 0.5) / count);
    const angle = i * goldenAngle + phase;
    return sun.clone().addScaledVector(right, Math.cos(angle) * radius)
      .addScaledVector(up, Math.sin(angle) * radius).normalize();
  });
}
for (const weather of ["dusk", "sunset"]) {
  const image = readFileSync(join(photos, "V3-" + weather + ".png"));
  const photo = PNG.sync.read(image);
  const receipt = JSON.parse(
    readFileSync(join(photos, "V3-" + weather + ".json"), "utf8"),
  ).diagnostics;
  if (
    receipt.commit !== report.source ||
    receipt.time !== t ||
    receipt.preset !== "V3" ||
    receipt.weather !== weather ||
    (experiment && (receipt.sourceDirty !== false || receipt.quality !== "high" ||
      receipt.backend !== "webgpu" || receipt.adapter.architecture !== "rdna-3" ||
      photo.width !== width || photo.height !== height))
  )
    throw Error("Wrong source photo");
  const settings = WEATHER[weather],
    elevation = skies[weather].elevation,
    azimuth = Math.atan2(settings.sun[2], settings.sun[0]);
  const sun = new Vector3(
    Math.cos(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.sin(azimuth) * Math.cos(elevation),
  ).normalize();
  const water = createWater(layout);
  water.update({
    time: t,
    delta: 0,
    sunDirection: sun,
    wind: settings.wind,
    weather,
    wetness: settings.wetness,
  });
  water.group.updateMatrixWorld(true);
  // The CPU query uses the exact indexed ocean grid and the geometric gravity waves.
  // The fine normal-only wave detail cannot move a shadow receiver.
  const sea = water.group.getObjectByName(
    "Continuous analytic coastal surface",
  );
  const vertices = sea.geometry.getAttribute("position");
  for (let i = 0; i < vertices.count; i++)
    vertices.setY(
      i,
      sampleWaveHeight(vertices.getX(i), vertices.getZ(i), t, settings.wind),
    );
  sea.geometry.computeBoundingBox();
  sea.geometry.computeBoundingSphere();
  const casters = [];
  water.launch.traverseVisible((m) => {
    if (m.isMesh && m.castShadow && !m.material.transparent) {
      casters.push(m);
    }
  });
  for (const m of [sea, ...casters]) {
    if (!m.geometry.boundsTree)
      m.geometry.boundsTree = new MeshBVH(m.geometry, { indirect: true });
    m.raycast = acceleratedRaycast;
  }
  const origin = new Vector3();
  const shadowHit = (receiver, direction) => {
    shadow.set(origin.copy(receiver).addScaledVector(direction, 0.001), direction);
    return shadow.intersectObjects(casters, false)[0];
  };
  const query = (x, y) => {
    screen.set((2 * (x + 0.5)) / width - 1, 1 - (2 * (y + 0.5)) / height);
    ray.setFromCamera(screen, camera);
    const w = ray.intersectObject(sea, false)[0];
    if (!w) return null;
    const hit = shadowHit(w.point, sun);
    return { receiver: w.point, hit };
  };
  const box = new Box3();
  for (const m of casters) box.expandByObject(m, true);
  const samples = [];
  for (const y of [
    690, 720, 745, 775, 810, 850, 875, 902, 930, 965, 1000, 1040, 1070,
  ]) {
    const spans = [];
    let current = null;
    for (let x = 100; x < 1800; x += 2) {
      const q = query(x, y);
      if (!q) continue;
      if (q.hit) {
        if (current === null) {
          current = { lo: x, hi: x };
          spans.push(current);
        }
        current.hi = x;
      } else current = null;
    }
    samples.push({ y, spans });
  }
  const points = [];
  for (const y of [850, 902, 965, 1020])
    for (const x of [
      720, 740, 760, 780, 795, 805, 815, 830, 850, 875, 900, 960, 1040, 1120,
    ]) {
      const q = query(x, y);
      if (!q) continue;
      const { hit, receiver } = q;
      const at = (y * width + x) * 4;
      points.push({
        pixel: [x, y],
        rgb: [...photo.data.subarray(at, at + 3)],
        receiver: receiver.toArray(),
        caster: hit?.object.name ?? null,
        material: hit?.object.material.name ?? null,
        shadowDistance: hit?.distance ?? null,
        hit: hit?.point.toArray() ?? null,
        triangle: hit?.faceIndex ?? null,
      });
    }
  // Predict the incoming silhouette per row before reading any corresponding image intensities.
  const edge = [];
  for (let y = 755; y <= 1005; y++) {
    const nearby = samples
      .filter((a) => a.spans.length)
      .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0].spans[0].lo;
    for (let x = nearby - 30; x <= nearby + 30; x++) {
      if (query(x, y)?.hit) {
        edge.push([x, y]);
        break;
      }
    }
  }
  const c = {
    edge,
    wind: settings.wind,
    sun: sun.toArray(),
    sunElevationDegrees: (elevation * 180) / Math.PI,
    photoSHA256: sha(image),
    casters: casters.map((m) => ({
      name: m.name,
      material: m.material.name,
      triangles:
        (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3,
    })),
    casterBox: [box.min.toArray(), box.max.toArray()],
    topToMeanSeaShadowMetres: box.max.y / Math.tan(elevation),
    spans: samples,
    points,
  };
  if (experiment) {
    const directions = [solarDirections(sun, 128, 0), solarDirections(sun, 512, 0.83)];
    const offsets = Array.from({ length: 49 }, (_, i) => i - 24);
    const rows = edge.filter(([, y]) => (y - 755) % 5 === 0).map(([x, y]) => {
      const values = offsets.map(dx => {
        const q = query(x + dx, y);
        if (!q) throw Error("Missing receiver in penumbra measurement");
        const coverage = directions.map(rays => {
          let open = 0;
          for (const d of rays) open += Number(!shadowHit(q.receiver, d));
          return open / rays.length;
        });
        return { center: Number(!q.hit), disc: coverage, centerDistance: q.hit?.distance ?? null };
      });
      return { origin: [x, y], values };
    });
    c.finiteSun = { radiusRadians: sunHalfAngle, directionCounts: directions.map(a => a.length), offsets, rows };
  }
  report.conditions[weather] = c;
}
writeFileSync(
  join(output, "ray-check.json"),
  JSON.stringify(report, null, 2) + "\n",
);
