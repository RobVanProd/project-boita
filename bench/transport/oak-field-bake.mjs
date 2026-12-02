/** Bake the production diffuse field using only the registered specimen and its finite neutral ground. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { IrradianceVoxelGrid } from "../../src/atmosphere/irradiance-bake.ts";
import { PROBE_WEATHER } from "../../src/atmosphere/irradiance-format.ts";

const [fixture, destination, mode] = process.argv.slice(2);
if (mode && mode !== "--directional-cutout") throw Error("Unknown oak field experiment " + mode);
if (!destination)
  throw Error(
    "Usage: node --import tsx bench/transport/oak-field-bake.mjs EXPORTED_CASE OUTPUT",
  );
await mkdir(destination, { recursive: true });
const spec = JSON.parse(
  await readFile(path.join(fixture, "scene.json"), "utf8"),
);
const bin = await readFile(path.join(fixture, "geometry.bin"));
const hash = (b) => createHash("sha256").update(b).digest("hex");
const textures = await Promise.all(
  spec.textures.map(async (t) => {
    const bytes = await readFile(path.join(fixture, t.filename)),
      im = await loadImage(bytes);
    const cv = createCanvas(im.width, im.height),
      ctx = cv.getContext("2d");
    ctx.drawImage(im, 0, 0);
    return {
      ...t,
      hash: hash(bytes),
      data: ctx.getImageData(0, 0, im.width, im.height).data,
      w: im.width,
      h: im.height,
    };
  }),
);
function attr(mesh, k) {
  const a = mesh.attributes[k];
  return new Float32Array(bin.buffer, bin.byteOffset + a.offset, a.length);
}
const [wood, leaves, ground] = spec.meshes;
if (
  spec.meshes.length !== 3 ||
  !ground.name.includes("18 percent diffuse ground")
)
  throw Error("Expected one tree and a finite measured ground plane");
const groundP = attr(ground, "position"),
  gx = [],
  gz = [];
for (let i = 0; i < groundP.length; i += 3) {
  gx.push(groundP[i]);
  gz.push(groundP[i + 2]);
  if (groundP[i + 1] !== groundP[1]) throw Error("Ground must be planar");
}
const [xmin, xmax, zmin, zmax] = [
  Math.min(...gx),
  Math.max(...gx),
  Math.min(...gz),
  Math.max(...gz),
];
const pigment = spec.materials[ground.material].color;
// Only the active weather bank is sampled. Duplicated solar directions make inactive banks immaterial.
const grid = new IrradianceVoxelGrid(
  PROBE_WEATHER.map(() => spec.lighting.sun.direction),
  (x, z) => {
    const onGround = x >= xmin && x <= xmax && z >= zmin && z <= zmax;
    return {
      height: onGround ? groundP[1] : -10000,
      color: onGround ? pigment : [0, 0, 0],
    };
  },
);
const srgb = Array.from({ length: 256 }, (_, c) =>
  c <= 10 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4,
);
const weights = [];
for (let row = 0; row < 4; row++)
  for (let col = 0; col < 4; col++) {
    let a = (row + 0.5) / 4,
      b = (col + 0.5) / 4;
    if (a + b > 1) {
      a = 1 - a;
      b = 1 - b;
    }
    weights.push([1 - a - b, a, b]);
  }
function coord(x, wrap) {
  return wrap === 1000
    ? x - Math.floor(x)
    : Math.min(0.9999999, Math.max(0, x));
}
const counts = [];
for (const mesh of [wood, leaves]) {
  const p = attr(mesh, "position"),
    uv = attr(mesh, "uv"),
    color = attr(mesh, "color");
  const material = spec.materials[mesh.material],
    tex = textures[material.maps.map];
  const [m0, m1, , m3, m4, , m6, m7] = tex.matrix;
  let accepted = 0,
    covered = 0;
  for (let t = 0; t < p.length / 9; t++) {
    const ix = 3 * t;
    const sum = [0, 0, 0];
    let hits = 0;
    for (const w of weights) {
      let u = 0,
        v = 0;
      for (let j = 0; j < 3; j++) {
        u += uv[2 * (ix + j)] * w[j];
        v += uv[2 * (ix + j) + 1] * w[j];
      }
      const x = Math.min(
        tex.w - 1,
        Math.floor(coord(m0 * u + m3 * v + m6, tex.wrapS) * tex.w),
      );
      const yUV = coord(m1 * u + m4 * v + m7, tex.wrapT);
      const y = Math.min(
        tex.h - 1,
        Math.floor((tex.flipY ? 1 - yUV : yUV) * tex.h),
      );
      const k = 4 * (x + tex.w * y);
      if (tex.data[k + 3] / 255 < material.alphaTest) continue;
      hits++;
      for (let c = 0; c < 3; c++) {
        let tint = 1;
        if (material.vertexColors)
          tint =
            w[0] * color[ix * 4 + c] +
            w[1] * color[(ix + 1) * 4 + c] +
            w[2] * color[(ix + 2) * 4 + c];
        sum[c] += material.color[c] * srgb[tex.data[k + c]] * tint;
      }
    }
    if (!hits) continue;
    accepted++;
    covered += hits / weights.length;
    grid.triangle(
      p.subarray(9 * t, 9 * t + 3),
      p.subarray(9 * t + 3, 9 * t + 6),
      p.subarray(9 * t + 6, 9 * t + 9),
      sum.map((v) => v / hits),
      hits / weights.length,
      undefined,
      mode === "--directional-cutout" && material.alphaTest > 0,
    );
  }
  counts.push({
    name: mesh.name,
    triangles: p.length / 9,
    coveredTriangles: accepted,
    meanCoverage: covered / (p.length / 9),
  });
}
const field = grid.bake(),
  native = gzipSync(field);
await writeFile(path.join(destination, "field.bin.gz"), native);
const receipt = {
  weather: spec.lighting.weather,
  cutoutTransport: mode ?? "axis-projected-area",
  geometrySha256: hash(bin),
  textures: textures.map((t) => [t.filename, t.hash]),
  bakeSha256: hash(native),
  groundBounds: [xmin, xmax, groundP[1], zmin, zmax],
  sun: spec.lighting.sun.direction,
  voxelMetres: 1.25,
  angularRays: 64,
  firstHitSkyRays: 12,
  textureSamplesPerTriangle: weights.length,
  counts,
  grid: grid.stats,
};
await writeFile(
  path.join(destination, "field.json"),
  JSON.stringify(receipt, null, 2) + "\n",
);
console.log(receipt.weather, receipt.geometrySha256, receipt.bakeSha256);
