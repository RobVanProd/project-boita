import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { DataTexture, Mesh, MeshStandardMaterial } from "three";
const root = path.resolve(process.argv[2]),
  base = path.join(root, "public/assets/vehicles/carconcept");
const { prepareVehicleAsset, instantiateVehicleAsset } = await import(
  pathToFileURL(path.join(root, "src/world/vehicle-asset.ts")).href
);
const digest = (b) => createHash("sha256").update(b).digest("hex");
const status = await prepareVehicleAsset({
  gltf: await readFile(path.join(base, "CarConcept.gltf"), "utf8"),
  loadBuffer: async (uri) => {
    const b = await readFile(path.join(base, uri));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  },
  loadTexture: async (uri) => {
    const im = await loadImage(await readFile(path.join(base, uri))),
      canvas = createCanvas(im.width, im.height),
      ctx = canvas.getContext("2d");
    ctx.drawImage(im, 0, 0);
    return new DataTexture(
      new Uint8Array(ctx.getImageData(0, 0, im.width, im.height).data),
      im.width,
      im.height,
    );
  },
});
if (status.state !== "ready") throw Error(status.error);
const vehicle = instantiateVehicleAsset(),
  mats = new Map(),
  textures = new Set(),
  pixels = new Map(),
  geometry = [];
vehicle.group.traverse((mesh) => {
  if (!(mesh instanceof Mesh)) return;
  const attrs = mesh.geometry.attributes;
  geometry.push([
    mesh.name,
    ...["position", "normal", "uv", "uv1"].map((k) => {
      const a = attrs[k]?.array;
      return a
        ? digest(Buffer.from(a.buffer, a.byteOffset, a.byteLength))
        : null;
    }),
  ]);
  for (const m of Array.isArray(mesh.material)
    ? mesh.material
    : [mesh.material]) {
    if (
      !(m instanceof MeshStandardMaterial) ||
      m.aoMap?.name !== "Occlusion.jpg" ||
      mats.has(m.name)
    )
      continue;
    const t = m.aoMap;
    textures.add(t);
    if (!pixels.has(t.source)) pixels.set(t.source, digest(t.image.data));
    mats.set(m.name, {
      name: m.name,
      aoStrength: m.aoMapIntensity,
      uv: t.channel,
      pixelSHA256: pixels.get(t.source),
      sampler: [t.wrapS, t.wrapT, t.minFilter, t.magFilter, t.anisotropy],
      matrix: t.matrix.toArray(),
      flipY: t.flipY,
      colorSpace: t.colorSpace,
    });
  }
});
console.log(
  JSON.stringify(
    {
      triangles: status.triangles,
      meshes: status.meshes,
      positionNormalTexcoordHash: digest(JSON.stringify(geometry)),
      textureObjects: textures.size,
      sourceImageObjects: pixels.size,
      materials: [...mats.values()].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    },
    null,
    2,
  ),
);
