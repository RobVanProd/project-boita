import { mkdir, writeFile, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { Matrix4 } from "three";
import { PNG } from "pngjs";
import { createVegetation } from "../../../src/vegetation/index.ts";
import { layout } from "../../../src/world/layout.ts";
const directory = process.argv[2];
if (!directory) throw Error("Pass the private bake directory.");
await mkdir(directory, { recursive: true });
const source = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const hash = (a) => createHash("sha256").update(a).digest("hex");
const raw = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const asset = "public/assets/vegetation/station-oak/sprigs.png";
const bytes = await readFile(asset),
  png = PNG.sync.read(bytes);
await writeFile(path.join(directory, "sprigs.rgba"), png.data);
const chosen = new Map([
  [173, "519773b4df46"],
  [76, "6324d3388aa1"],
]);
const system = createVegetation(layout);
system.group.updateMatrixWorld(true);
const forms = {},
  specimens = [];
let id = 0;
for (const batch of system.group.children.filter(
  (x) => x.name === "Coastal live oak: leaves",
)) {
  for (let i = 0; i < batch.count; i++, id++) {
    if (!chosen.has(id)) continue;
    const geom = batch.geometry,
      attr = geom.attributes;
    const fullHash = hash(raw(attr.position.array)),
      form = fullHash.slice(0, 12);
    if (form !== chosen.get(id))
      throw Error("Production crown geometry or planting order changed");
    const m = new Matrix4();
    batch.getMatrixAt(i, m);
    m.premultiply(batch.matrixWorld);
    specimens.push({
      id: "oak-" + id,
      form,
      instanceMatrix: m.toArray(),
      root: m.toArray().slice(12, 15),
      batch: system.group.children.indexOf(batch),
      instanceIndex: i,
    });
    if (forms[form]) continue;
    geom.computeBoundingBox();
    const rows = new Float32Array(attr.position.count * 11);
    let bendHeight;
    for (let j = 0; j < attr.position.count; j++) {
      const k = j * 11;
      rows.set(
        [
          attr.position.getX(j),
          attr.position.getY(j),
          attr.position.getZ(j),
          attr.normal.getX(j),
          attr.normal.getY(j),
          attr.normal.getZ(j),
          attr.uv.getX(j),
          attr.uv.getY(j),
          attr.color.getX(j),
          attr.color.getY(j),
          attr.color.getZ(j),
        ],
        k,
      );
      const bend = attr.bend.getX(j);
      if (bend > 0.1 && bend < 0.9) bendHeight = attr.position.getY(j) / bend;
    }
    const indices = Uint32Array.from(geom.index.array);
    await writeFile(path.join(directory, form + ".f32"), raw(rows));
    await writeFile(path.join(directory, form + ".u32"), raw(indices));
    forms[form] = {
      positionSha256: fullHash,
      attributeSha256: hash(raw(rows)),
      indicesSha256: hash(raw(indices)),
      vertexCount: attr.position.count,
      triangles: indices.length / 3,
      boundsMin: geom.boundingBox.min.toArray(),
      boundsMax: geom.boundingBox.max.toArray(),
      bendHeight,
    };
  }
}
if (specimens.length !== 2 || Object.keys(forms).length !== 2)
  throw Error("Expected two different oak forms");
system.dispose();
await writeFile(
  path.join(directory, "input.json"),
  JSON.stringify(
    {
      source,
      forms,
      specimens,
      sourceTexture: {
        path: asset,
        sha256: hash(bytes),
        width: png.width,
        height: png.height,
        source: JSON.parse(
          await readFile(
            "public/assets/vegetation/station-oak/source.json",
            "utf8",
          ),
        ),
      },
    },
    null,
    2,
  ) + "\n",
);
