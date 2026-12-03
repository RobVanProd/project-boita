import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  TextureLoader,
  DataTexture,
  Vector3,
  BufferGeometry,
  Float32BufferAttribute,
  DoubleSide,
  Ray,
  Triangle,
} from "three";
import { MeshBVH } from "three-mesh-bvh";
import { prepareVehicleAsset } from "../../../src/world/vehicle-asset.ts";
import { prepareDriverScan } from "../../../src/world/driver-scan.ts";
import { createVehicles } from "../../../src/world/vehicles.ts";
import { layout } from "../../../src/world/layout.ts";

export const sha = (data) => createHash("sha256").update(data).digest("hex");
export async function buildHero(cityFleet, viewer) {
  globalThis.document = {
    createElement: () => createCanvas(8, 8),
    createElementNS: () => createCanvas(8, 8),
  };
  const cache = new Map(),
    hashes = {};
  async function decoded(path) {
    const data = await readFile(path);
    hashes[path] = sha(data);
    const image = await loadImage(data),
      canvas = createCanvas(image.width, image.height),
      ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const map = new DataTexture(
      new Uint8Array(ctx.getImageData(0, 0, image.width, image.height).data),
      image.width,
      image.height,
    );
    return map;
  }
  for (const file of await readdir("public/assets/driver"))
    if (/\.(jpg|webp)$/i.test(file))
      cache.set(
        "/assets/driver/" + file,
        await decoded("public/assets/driver/" + file),
      );
  TextureLoader.prototype.load = function (url, done) {
    const t = cache.get(url);
    if (!t) throw Error("Unresolved " + url);
    if (done) queueMicrotask(() => done(t));
    return t;
  };
  const base = "public/assets/vehicles/carconcept/";
  const gltf = await readFile(base + "CarConcept.gltf", "utf8");
  hashes[base + "CarConcept.gltf"] = sha(gltf);
  const report = await prepareVehicleAsset({
    basePath: base,
    gltf,
    loadBuffer: async (f) => {
      const b = await readFile(base + f);
      hashes[base + f] = sha(b);
      return Uint8Array.from(b).buffer;
    },
    loadTexture: async (f) => decoded(base + f),
  });
  if (report.state !== "ready") throw Error(report.error);
  const head = await readFile("public/assets/driver/LeePerrySmith.glb");
  hashes["public/assets/driver/LeePerrySmith.glb"] = sha(head);
  await prepareDriverScan(Uint8Array.from(head).buffer);
  const fleet = createVehicles(layout, cityFleet, viewer);
  fleet.update({ time: 42, weather: "noon" });
  fleet.group.updateMatrixWorld(true);
  const hero = fleet.hero;
  for (const o of [hero])
    o.traverse((x) => {
      if (x.isSkinnedMesh) x.skeleton.update();
    });
  return { hero, hashes, fleet };
}

const SRGB = Array.from({ length: 256 }, (_, i) => {
  const f = i / 255;
  return f <= 0.04045 ? f / 12.92 : ((f + 0.055) / 1.055) ** 2.4;
});
const textureRaster = new WeakMap();
function readTexel(map, u, v, linear) {
  let image = textureRaster.get(map);
  if (!image) {
    const src = map.image;
    if (ArrayBuffer.isView(src.data)) image = src;
    else if (src.getContext)
      image = src.getContext("2d").getImageData(0, 0, src.width, src.height);
    else throw Error("Undecoded " + map.name);
    textureRaster.set(map, image);
  }
  map.updateMatrix();
  const m = map.matrix.elements,
    tx = m[0] * u + m[3] * v + m[6],
    ty = m[1] * u + m[4] * v + m[7];
  const coord = (a, size, wrap) =>
    Math.min(
      size - 1,
      Math.max(0, Math.floor((wrap === 1000 ? a - Math.floor(a) : a) * size)),
    );
  const i =
    4 *
    (coord(tx, image.width, map.wrapS) +
      image.width * coord(map.flipY ? 1 - ty : ty, image.height, map.wrapT));
  return [0, 1, 2].map((j) =>
    linear ? SRGB[image.data[i + j]] : image.data[i + j] / 255,
  );
}

export function makeShell(hero, select, glazing = false) {
  const positions = [],
    uvs = [],
    colors = [],
    materialIds = [],
    materials = [],
    keys = new Map(),
    skin = new Vector3(),
    counts = {};
  hero.traverseVisible((o) => {
    if (!o.isMesh || !o.layers.isEnabled(0) || !select(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material],
      g = o.geometry,
      pos = g.getAttribute("position"),
      uv = g.getAttribute("uv"),
      color = g.getAttribute("color");
    for (const group of mats.length === 1
      ? [{ start: 0, count: g.index?.count ?? pos.count, materialIndex: 0 }]
      : g.groups) {
      const mat = mats[group.materialIndex];
      if (
        !mat.visible ||
        (glazing
          ? mat.name !== "carconcept-Glass"
          : mat.transparent || mat.opacity < 0.999)
      )
        continue;
      if (mat.alphaTest > 0 || mat.alphaMap)
        throw Error("Masked donor requires evaluation: " + mat.name);
      let id = keys.get(mat);
      if (id === undefined) {
        id = materials.length;
        keys.set(mat, id);
        materials.push(mat);
      }
      for (let i = group.start; i < group.start + group.count; i++) {
        const k = g.index?.getX(i) ?? i;
        o.getVertexPosition(k, skin).applyMatrix4(o.matrixWorld);
        positions.push(skin.x, skin.y, skin.z);
        uvs.push(uv?.getX(k) ?? 0, uv?.getY(k) ?? 0);
        if (mat.vertexColors && color)
          colors.push(color.getX(k), color.getY(k), color.getZ(k));
        else colors.push(1, 1, 1);
        if ((i - group.start) % 3 === 0) {
          materialIds.push(id);
          counts[mat.name] = (counts[mat.name] ?? 0) + 1;
        }
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const bvh = new MeshBVH(geometry, { indirect: true });
  const uv = Float32Array.from(uvs),
    col = Float32Array.from(colors);
  const p = new Vector3(),
    q = new Vector3(),
    s = new Vector3(),
    bary = new Vector3(),
    ray = new Ray();
  const position = geometry.getAttribute("position");
  function hit(origin, dir) {
    ray.set(origin, dir);
    return bvh.raycastFirst(ray, DoubleSide, 0.0002, 15);
  }
  function surface(h) {
    const face = h.faceIndex,
      mat = materials[materialIds[face]],
      i = 3 * face;
    p.fromBufferAttribute(position, i);
    q.fromBufferAttribute(position, i + 1);
    s.fromBufferAttribute(position, i + 2);
    Triangle.getBarycoord(h.point, p, q, s, bary);
    const mix = (arr, channels, k) =>
      arr[i * channels + k] * bary.x +
      arr[(i + 1) * channels + k] * bary.y +
      arr[(i + 2) * channels + k] * bary.z;
    const u = mix(uv, 2, 0),
      v = mix(uv, 2, 1);
    const tint = mat.color?.toArray() ?? [1, 1, 1],
      map = mat.map ? readTexel(mat.map, u, v, true) : [1, 1, 1];
    const metallic =
      (mat.metalness ?? 0) *
      (mat.metalnessMap ? readTexel(mat.metalnessMap, u, v, false)[2] : 1);
    const albedo = tint.map(
      (a, k) => a * map[k] * mix(col, 3, k) * (1 - metallic),
    );
    if (!albedo.every(Number.isFinite))
      throw Error(
        JSON.stringify({
          face,
          mat: mat.name,
          map,
          u,
          v,
          albedo,
          tint,
          metallic,
          bary,
        }),
      );
    return { name: mat.name, albedo };
  }
  return {
    hit,
    surface,
    counts,
    fingerprint: sha(Buffer.from(position.array.buffer)),
    materialAt: (h) => materials[materialIds[h.faceIndex]].name,
  };
}
