import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  DoubleSide,
  Raycaster,
  Vector3,
} from "three";
import { computeBoundsTree, acceleratedRaycast } from "three-mesh-bvh";
const root = process.argv[2],
  input = path.join(root, "input"),
  atlas = path.join(root, "atlas");
const manifest = JSON.parse(await readFile(path.join(atlas, "manifest.json")));
const source = await readFile(path.join(input, "sprigs.rgba"));
const { width: w, height: h } = manifest.sourceTexture;
function alpha(u, v) {
  const X = (u - Math.floor(u)) * w - 0.5,
    Y = (1 - v - Math.floor(1 - v)) * h - 0.5,
    x = Math.floor(X),
    y = Math.floor(Y);
  const read = (i, j) =>
    source[4 * (((j + h) % h) * w + ((i + w) % w)) + 3] / 255;
  const a = X - x,
    b = Y - y;
  return (
    (read(x, y) * (1 - a) + read(x + 1, y) * a) * (1 - b) +
    (read(x, y + 1) * (1 - a) + read(x + 1, y + 1) * a) * b
  );
}
function oct(x, y) {
  let a = (x / 255) * 2 - 1,
    b = (y / 255) * 2 - 1,
    z = 1 - Math.abs(a) - Math.abs(b);
  if (z < 0) {
    const oa = a;
    a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
    b = (1 - Math.abs(oa)) * (b < 0 ? -1 : 1);
  }
  return new Vector3(a, b, z).normalize();
}
const samples = [];
for (const [form, r] of Object.entries(manifest.forms)) {
  const bytes = Uint8Array.from(
    await readFile(path.join(input, form + ".f32")),
  );
  const verts = new Float32Array(bytes.buffer);
  const idx = new Uint32Array(
    Uint8Array.from(await readFile(path.join(input, form + ".u32"))).buffer,
  );
  const arrays = { position: [], normal: [], uv: [] };
  for (let k = 0; k < verts.length; k += 11) {
    arrays.position.push(...verts.slice(k, k + 3));
    arrays.normal.push(...verts.slice(k + 3, k + 6));
    arrays.uv.push(...verts.slice(k + 6, k + 8));
  }
  const g = new BufferGeometry();
  for (const [n, a] of Object.entries(arrays))
    g.setAttribute(n, new Float32BufferAttribute(a, n === "uv" ? 2 : 3));
  g.setIndex(Array.from(idx));
  g.computeBoundsTree = computeBoundsTree;
  g.computeBoundsTree();
  const mesh = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
  mesh.raycast = acceleratedRaycast;
  mesh.updateMatrixWorld();
  const centre = new Vector3(...r.center),
    ray = new Raycaster();
  const side = manifest.tileSize,
    spp = manifest.supersamplingPerAxis;
  for (const witness of manifest.validationSamples.filter(
    (v) => v.form === form,
  )) {
    const f = manifest.frames[witness.frame],
      n = new Vector3(...f.N),
      u = new Vector3(...f.U),
      v = new Vector3(...f.V);
    const all = [];
    let best = null;
    for (let j = 0; j < spp; j++)
      for (let i = 0; i < spp; i++) {
        const X = witness.texel[0] + (i + 0.5) / spp,
          Y = witness.texel[1] + (j + 0.5) / spp;
        const near = centre
          .clone()
          .addScaledVector(u, ((2 * X) / side - 1) * r.halfExtent)
          .addScaledVector(v, (1 - (2 * Y) / side) * r.halfExtent)
          .addScaledVector(n, r.depthExtent + 1);
        ray.set(near, n.clone().negate());
        const hit = ray
          .intersectObject(mesh, false)
          .find((k) => k.uv && alpha(k.uv.x, k.uv.y) >= 0.28);
        if (!hit) continue;
        const z = hit.point.clone().sub(centre).dot(n),
          dx = i + 0.5 - spp / 2,
          dy = j + 0.5 - spp / 2,
          proximity = dx * dx + dy * dy;
        // getIntersection normal is face-forward even if source vertex normals diverge from the face.
        const indices = [hit.face.a, hit.face.b, hit.face.c];
        const ns = indices.map((k) =>
          new Vector3().fromBufferAttribute(g.attributes.normal, k),
        );
        const p = indices.map((k) =>
          new Vector3().fromBufferAttribute(g.attributes.position, k),
        );
        const a = p[1].clone().sub(p[0]),
          b = p[2].clone().sub(p[0]),
          c = hit.point.clone().sub(p[0]);
        const aa = a.dot(a),
          ab = a.dot(b),
          bb = b.dot(b),
          ac = a.dot(c),
          bc = b.dot(c);
        const den = aa * bb - ab * ab,
          wb = (bb * ac - ab * bc) / den,
          wc = (aa * bc - ab * ac) / den;
        const normal = ns[0]
          .clone()
          .multiplyScalar(1 - wb - wc)
          .addScaledVector(ns[1], wb)
          .addScaledVector(ns[2], wc)
          .normalize()
          .multiplyScalar(a.clone().cross(b).dot(n) >= 0 ? 1 : -1);
        all.push(hit);
        if (
          !best ||
          proximity < best.proximity ||
          (proximity === best.proximity && z > best.z)
        )
          best = { z, normal, proximity };
      }
    assert.ok(best, "Unexpected empty witness");
    const measured = Math.round((all.length / spp ** 2) * 255);
    const d = Math.abs(best.z - witness.signedDepth);
    const angle =
      (best.normal.angleTo(oct(...witness.geometryBytes)) * 180) / Math.PI;
    samples.push({
      form,
      frame: witness.frame,
      kind: witness.kind,
      texel: witness.texel,
      alphaErrorBytes: measured - witness.colorBytes[3],
      depthErrorMetres: d,
      normalErrorDegrees: angle,
    });
  }
}
const m = (k) => Math.max(...samples.map((s) => Math.abs(s[k])));
const summary = {
  independentRays: samples.length * manifest.supersamplingPerAxis ** 2,
  witnesses: samples.length,
  maxCoverageErrorBytes: m("alphaErrorBytes"),
  maxDepthErrorMetres: m("depthErrorMetres"),
  maxNormalErrorDegrees: m("normalErrorDegrees"),
  samples,
};
await writeFile(
  path.join(root, "ray-validation.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
console.log(
  "rays",
  summary.independentRays,
  "max errors",
  summary.maxCoverageErrorBytes,
  summary.maxDepthErrorMetres,
  summary.maxNormalErrorDegrees,
);
assert.equal(summary.maxCoverageErrorBytes, 0);
assert.ok(summary.maxDepthErrorMetres < 0.0002);
assert.ok(summary.maxNormalErrorDegrees < 1);
