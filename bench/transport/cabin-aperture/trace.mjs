/** Geometry-conditioned, sun-free cabin irradiance on registered production skin points. CPU only. */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";
import { gunzipSync } from "node:zlib";
import { CoastalIrradiance } from "../../../src/atmosphere/irradiance.ts";
import { Color, PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import { buildHero, makeShell, sha } from "./hero.mjs";
import { WEATHER } from "../../../src/atmosphere/environment.ts";

const dir = process.argv[2],
  sampleCount = Number(process.argv[3] ?? 2048);
if (!dir || !Number.isInteger(sampleCount) || sampleCount < 64)
  throw Error("Supply output folder and at least 64 paths per replicate.");
const witnesses = JSON.parse(
  await readFile(path.join(dir, "witnesses.json"), "utf8"),
);
const skyRecord = JSON.parse(await readFile("assets/skies.json", "utf8")).noon;
const skyPNG = await readFile(skyRecord.path),
  sky = PNG.sync.read(skyPNG);
const weather = WEATHER.noon,
  turn = 2 * Math.PI,
  azimuth = skyRecord.sunU - Math.atan2(weather.sun[2], weather.sun[0]) / turn;
const { hero, hashes } = await buildHero();
const skinName = "Lee Perry-Smith photographic skin";
const occupantNode = (o) => {
  for (let q = o; q; q = q.parent)
    if (
      ["driver-mannequin", "lee-perry-smith-head"].includes(
        q.userData.assetId,
      ) ||
      /driver-|driver_|driver |skin|shirt|glasses|Lee Perry/i.test(q.name) ||
      q.isSkinnedMesh
    )
      return true;
  return false;
};
const full = makeShell(hero, () => true),
  occupant = makeShell(
    hero,
    (o) => occupantNode(o) || /driver|lee perry/i.test(o.material?.name ?? ""),
  );
const skin = makeShell(hero, (o) => o.material?.name === skinName);
const glass = makeShell(hero, () => true, true);
const fieldData = await readFile(
  "public/assets/lighting/coastal-irradiance.bin.gz",
);
const field = new CoastalIrradiance(Uint8Array.from(gunzipSync(fieldData)));
const transfers = JSON.parse(
  await readFile("assets/sky-transport.json", "utf8"),
);
field.setLighting(
  "noon",
  new Color(1, 1, 1),
  0,
  new Vector3(...transfers.noon.skyIrradiance).multiplyScalar(
    weather.skyRadiance,
  ),
);
const EPS = 0.00035,
  UP = new Vector3(0, 1, 0);
const scaleRGB = (v, s) => v.map((c) => c * s);
function skyRGB(d, cfg = { sky, azimuth, radiance: weather.skyRadiance }) {
  const sky = cfg.sky,
    azimuth = cfg.azimuth;
  const x =
    ((((Math.atan2(d.z, d.x) / turn + azimuth) % 1) + 1) % 1) * sky.width - 0.5;
  const y =
    ((Math.acos(Math.max(0, Math.min(1, d.y))) * 2) / Math.PI) * sky.height -
    0.5;
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    u = x - x0,
    v = y - y0;
  function byte(i, j, k) {
    const col = (i + sky.width) % sky.width,
      row = Math.max(0, Math.min(sky.height - 1, j));
    return sky.data[4 * (row * sky.width + col) + k] / 255;
  }
  const t = Math.max(0, Math.min(1, (d.y + 0.18) / 0.168)),
    fade = t * t * (3 - 2 * t);
  return [0, 1, 2].map((k) => {
    const e =
      (byte(x0, y0, k) * (1 - u) + byte(x0 + 1, y0, k) * u) * (1 - v) +
      (byte(x0, y0 + 1, k) * (1 - u) + byte(x0 + 1, y0 + 1, k) * u) * v;
    return (2 ** (3 * e) - 1) * cfg.radiance * fade;
  });
}
// Equal solid-angle directions in the car's local frame. Shadow/transport weights
// have no lighting data; evaluate against a different sky without refitting them.
const inverseHero = hero.matrixWorld.clone().invert();
const skies = JSON.parse(await readFile("assets/skies.json", "utf8"));
const lighting = {};
for (const name of ["noon", "overcast", "sunset"]) {
  const record = skies[name],
    w = WEATHER[name],
    bytes = await readFile(record.path);
  lighting[name] = {
    sky: PNG.sync.read(bytes),
    azimuth: record.sunU - Math.atan2(w.sun[2], w.sun[0]) / turn,
    radiance: w.skyRadiance,
    sha: sha(bytes),
  };
}
function sector(direction) {
  const local = direction.clone().transformDirection(inverseHero);
  const az = (Math.atan2(local.z, local.x) / turn + 1) % 1;
  return Math.floor(az * 8) + 8 * Math.min(3, Math.floor((local.y + 1) * 2));
}
const domeMeans = {};
for (const [name, cfg] of Object.entries(lighting)) {
  domeMeans[name] = Array.from({ length: 32 }, (_, b) => {
    const mean = [0, 0, 0];
    const grid = 32;
    for (let j = 0; j < grid; j++)
      for (let i = 0; i < grid; i++) {
        const az = (turn * ((b % 8) + (i + 0.5) / grid)) / 8,
          y = -1 + (Math.floor(b / 8) + (j + 0.5) / grid) * 0.5,
          r = Math.sqrt(1 - y * y);
        const dir = new Vector3(
          r * Math.cos(az),
          y,
          r * Math.sin(az),
        ).transformDirection(hero.matrixWorld);
        skyRGB(dir, cfg).forEach((v, k) => (mean[k] += v / (grid * grid)));
      }
    return mean;
  });
}
// Transmission-only branch of the same parallel clear sheet used by the front pane and glass shadows.
function sheetReflection(c) {
  const t = Math.sqrt(1 - (1 - c * c) / 2.25);
  const s = ((c - 1.5 * t) / (c + 1.5 * t)) ** 2,
    p = ((t - 1.5 * c) / (t + 1.5 * c)) ** 2;
  return s / (1 + s) + p / (1 + p);
}
function glazedTransmission(from, dir, maxDistance) {
  let origin = from,
    transmission = 1,
    remaining = maxDistance;
  for (let i = 0; i < 12; i++) {
    const h = glass.hit(origin, dir);
    if (!h || h.distance >= remaining) return transmission;
    const c = Math.min(1, Math.abs(h.face.normal.dot(dir)));
    transmission *= 1 - sheetReflection(c);
    remaining -= h.distance + EPS;
    origin = h.point.clone().addScaledVector(dir, EPS);
  }
  throw Error("Excess glass crossings");
}
function random(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return (x + 0.5) / 4294967296;
  };
}
function cosine(n, u, v) {
  const tangent = new Vector3()
    .crossVectors(Math.abs(n.y) < 0.95 ? UP : new Vector3(1, 0, 0), n)
    .normalize();
  const t = turn * v,
    r = Math.sqrt(u);
  return tangent
    .clone()
    .multiplyScalar(r * Math.cos(t))
    .addScaledVector(new Vector3().crossVectors(n, tangent), r * Math.sin(t))
    .addScaledVector(n, Math.sqrt(1 - u))
    .normalize();
}
const zero = () => [0, 0, 0];
function trace(
  shell,
  point,
  normal,
  faceNormal,
  receiver,
  rep,
  scatterGlass = false,
) {
  const stats = {
    unobstructedDome: zero(),
    aperture: zero(),
    throughGround: zero(),
    throughShell: zero(),
    shellAndGround: zero(),
    depth: Array.from({ length: 6 }, zero),
    glassAperture: zero(),
    glassBounce: zero(),
    firstHit: {},
    firstSky: 0,
    truncated: 0,
  };
  if (scatterGlass) {
    stats.skyTransfer = Array.from({ length: 32 }, zero);
    stats.bounceTransfer = Array.from({ length: 32 }, zero);
    stats.holdout = { overcast: zero(), sunset: zero() };
  }
  const scramble = random(85973 + receiver * 60101 + rep * 77491),
    shift = [scramble(), scramble()];
  const inc = (target, src) => {
    for (let c = 0; c < 3; c++) target[c] += src[c] / sampleCount;
  };
  for (let k = 0; k < sampleCount; k++) {
    let direction = cosine(
      normal,
      (shift[0] + (k + 0.5) / sampleCount) % 1,
      (shift[1] + k * 0.618033988749895) % 1,
    );
    const rand = random(
      (receiver * 2654435761 + rep * 977313 + Math.imul(k + 1, 2246822519)) >>>
        0,
    );
    inc(stats.unobstructedDome, skyRGB(direction));
    let origin = point.clone().addScaledVector(faceNormal, EPS),
      weight = [1, 1, 1],
      glassWeight = 1,
      road = false,
      vehicle = false;
    for (let depth = 0; depth <= 5; depth++) {
      let hit, groundT, isRoad;
      for (let boundary = 0; ; boundary++) {
        hit = shell.hit(origin, direction);
        groundT =
          direction.y < -1e-8 ? (2.676 - origin.y) / direction.y : Infinity;
        isRoad =
          groundT > EPS &&
          groundT < (hit?.distance ?? Infinity) &&
          Number.isFinite(groundT);
        if (!scatterGlass) break;
        const sheet = glass.hit(origin, direction);
        if (
          !sheet ||
          sheet.distance >= (isRoad ? groundT : (hit?.distance ?? Infinity))
        )
          break;
        if (boundary > 40) throw Error("Glass path failed to escape");
        const reflected = sheetReflection(
          Math.min(1, Math.abs(sheet.face.normal.dot(direction))),
        );
        if (rand() < reflected)
          direction.reflect(sheet.face.normal).normalize();
        origin = sheet.point.clone().addScaledVector(direction, EPS);
      }
      if (shell === full && !scatterGlass)
        glassWeight *= glazedTransmission(
          origin,
          direction,
          isRoad ? groundT : (hit?.distance ?? Infinity),
        );
      if (!isRoad && !hit) {
        const energy = skyRGB(direction).map((c, i) => c * weight[i]);
        inc(stats.depth[depth], energy);
        if (scatterGlass) {
          const b = sector(direction);
          inc(
            depth === 0 ? stats.skyTransfer[b] : stats.bounceTransfer[b],
            weight,
          );
          for (const name of ["overcast", "sunset"])
            inc(
              stats.holdout[name],
              skyRGB(direction, lighting[name]).map((e, i) => e * weight[i]),
            );
        }
        inc(
          !road && !vehicle
            ? stats.aperture
            : road && vehicle
              ? stats.shellAndGround
              : road
                ? stats.throughGround
                : stats.throughShell,
          energy,
        );
        inc(
          depth === 0 ? stats.glassAperture : stats.glassBounce,
          scaleRGB(energy, glassWeight),
        );
        if (depth === 0) stats.firstSky++;
        break;
      }
      if (depth === 5) {
        stats.truncated++;
        break;
      }
      let at, norm, albedo, name;
      if (isRoad) {
        at = origin.clone().addScaledVector(direction, groundT);
        norm = UP;
        albedo = witnesses.medianRoadRGB;
        name = "road plane";
        road = true;
      } else {
        at = hit.point;
        norm = hit.face.normal.clone();
        if (norm.dot(direction) > 0) norm.negate();
        const mat = shell.surface(hit);
        albedo = mat.albedo;
        name = mat.name;
        vehicle = true;
      }
      if (depth === 0) stats.firstHit[name] = (stats.firstHit[name] ?? 0) + 1;
      for (let i = 0; i < 3; i++) weight[i] *= albedo[i];
      origin = at.clone().addScaledVector(norm, EPS);
      direction = cosine(norm, rand(), rand());
    }
  }
  return stats;
}
const head = hero.getObjectByProperty("name", skinName);
const contact = JSON.parse(
  await readFile("docs/media/driver-overhand/reset-contact.json", "utf8"),
);
const gripHash = sha(
  (await readFile("src/world/driver-grip-overhand.json", "utf8")).replaceAll(
    "\r\n",
    "\n",
  ),
);
if (gripHash !== contact.assetSha256)
  throw Error("Current reset hand source failed identity check");
const reference = {
  gripHash,
  domeMeans,
  skyFiles: Object.fromEntries(
    Object.entries(lighting).map(([k, v]) => [k, v.sha]),
  ),
  method:
    "CPU matched clear apertures, sun-free production HDR, diffuse traced dry cabin and road, five reflected hits",
  sampleCount,
  replicates: 2,
  rig: hero.matrixWorld.toArray(),
  shellSha: full.fingerprint,
  occupantSha: occupant.fingerprint,
  fieldSha: sha(fieldData),
  glassTriangles: glass.counts,
  materialTriangles: full.counts,
  occupantTriangles: occupant.counts,
  sky: {
    path: skyRecord.path,
    sha: sha(skyPNG),
    radiance: weather.skyRadiance,
    azimuth,
  },
  inputs: hashes,
  views: {},
};
for (const [view, setup] of Object.entries(witnesses.views)) {
  const matrixError = Math.max(
    ...head.matrixWorld.elements.map((x, i) =>
      Math.abs(x - setup.headMatrix[i]),
    ),
  );
  if (matrixError > 1e-8)
    throw Error("Scan pose changed relative to registered camera");
  const camera = new PerspectiveCamera();
  camera.matrixWorld.fromArray(setup.camera);
  camera.projectionMatrix.fromArray(setup.lens);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const rc = new Raycaster();
  const output = [],
    rejected = [];
  for (const [i, w] of setup.samples.entries()) {
    rc.setFromCamera(
      new Vector2((w.x + 0.5) / 960 - 1, 1 - (w.y + 0.5) / 540),
      camera,
    );
    const first = skin.hit(rc.ray.origin, rc.ray.direction);
    if (!first) {
      rejected.push({ x: w.x, y: w.y, reason: "no current scanned skin" });
      continue;
    }
    const through = full.hit(rc.ray.origin, rc.ray.direction);
    if (through && through.distance < first.distance - 0.001) {
      rejected.push({ x: w.x, y: w.y, reason: full.materialAt(through) });
      continue;
    }
    const normal = new Vector3(...w.normal).normalize(),
      geometric = first.face.normal.clone();
    if (geometric.dot(rc.ray.direction) > 0) geometric.negate();
    const trials = {};
    for (const [key, shell] of Object.entries({ occupant, full }))
      trials[key] = [0, 1].map((rep) =>
        trace(
          shell,
          first.point,
          normal,
          geometric,
          i + (view === "V7" ? 100 : 0),
          rep,
        ),
      );
    trials.scattering = [0, 1].map((rep) =>
      trace(
        full,
        first.point,
        normal,
        geometric,
        i + (view === "V7" ? 100 : 0),
        rep,
        true,
      ),
    );
    const localField = field.sampleAt(first.point, normal);
    output.push({
      ...w,
      fieldSkyVisibility: localField.skyVisibility,
      fieldSkyBounce: localField.bounceIrradiance
        .toArray()
        .map((x) => x / Math.PI),
      position: first.point.toArray(),
      geometric: geometric.toArray(),
      trials,
    });
  }
  if (output.length === 0) throw Error("No registered receivers for " + view);
  reference.views[view] = { matrixError, accepted: output, rejected };
  console.log(view, output.length, rejected);
}
await writeFile(
  path.join(dir, "paths-" + sampleCount + ".json"),
  JSON.stringify(reference) + "\n",
);
