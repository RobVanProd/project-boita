// Export the actual opaque material batch that contains the overhead conductors.
// No shaders, camera renders, texture pixels, or measured registration residuals are used.
import { createCanvas } from '@napi-rs/canvas';
import { Mesh, Texture, TextureLoader, Vector3 } from 'three';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [sourceRoot, output] = process.argv.slice(2);
if (!sourceRoot || !output)
  throw Error('Usage: node --import tsx bench/sky-occluders.mjs SOURCE_ROOT OUTPUT_DIR');
const source = (relative) => import(pathToFileURL(path.resolve(sourceRoot, relative)).href);
globalThis.document = {
  createElement(tag) {
    if (tag !== 'canvas') throw Error('Unexpected element ' + tag);
    return createCanvas(512, 512);
  },
};
TextureLoader.prototype.load = function (_url, onLoad) {
  const t = new Texture();
  queueMicrotask(() => onLoad?.(t));
  return t;
};
const [{ createSettlement }, { layout }] = await Promise.all([
  source('src/world/settlement.ts'),
  source('src/world/layout.ts'),
]);
const world = createSettlement(layout).group;
world.updateMatrixWorld(true);
const vertices = [],
  point = new Vector3();
let meshes = 0;
world.traverse((o) => {
  if (!(o instanceof Mesh) || o.material?.name !== 'rubber-dock-fenders') return;
  if (o.material.transparent || o.material.alphaTest || o.material.alphaMap)
    throw Error('Expected opaque geometric blocker');
  meshes++;
  const g = o.geometry,
    positions = g.getAttribute('position'),
    n = g.index?.count ?? positions.count;
  for (let j = 0; j < n; j++) {
    point.fromBufferAttribute(positions, g.index?.getX(j) ?? j).applyMatrix4(o.matrixWorld);
    vertices.push(point.x, point.y, point.z);
  }
});
if (!meshes || vertices.length % 9) throw Error('Incomplete conductor material batch');
const data = Buffer.from(new Float32Array(vertices).buffer);
const metadata = {
  material: 'rubber-dock-fenders',
  includes: 'All triangles in this authored material, including the wires and dock equipment.',
  meshes,
  triangles: vertices.length / 9,
  type: 'float32-le-world-triangle-xyz',
  file: 'foreground.f32',
  sha256: createHash('sha256').update(data).digest('hex'),
};
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'foreground.f32'), data);
await writeFile(path.join(output, 'foreground.json'), JSON.stringify(metadata, null, 2));
console.log(metadata);
