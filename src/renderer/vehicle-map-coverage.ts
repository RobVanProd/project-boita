import { Mesh, Texture, type Object3D } from 'three';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

// Renderer._getShadowNodes samples the base-map alpha even for opaque glTF materials.
const opaqueSources = new WeakSet<Texture['source']>();

/** True only for an embedded color format whose decoded texels have no alpha channel. */
export function encodedMapIsOpaque(data: ArrayBuffer, mime: string): boolean {
  const u = new Uint8Array(data);
  if (mime === 'image/jpeg') return u.length >= 4 && u[0] === 255 && u[1] === 216 && u[2] === 255;
  if (mime !== 'image/png' || u.length < 33) return false;
  const v = new DataView(data);
  if (v.getUint32(0) !== 0x89504e47 || v.getUint32(4) !== 0x0d0a1a0a ||
      v.getUint32(8) !== 13 || v.getUint32(12) !== 0x49484452) return false;
  // Leave indexed, RGB-alpha, and grayscale-alpha with their original shadow shader.
  if (u[25] !== 0 && u[25] !== 2) return false;
  for (let start = 33; start + 12 <= u.length;) {
    const size = v.getUint32(start), code = v.getUint32(start + 4);
    if (start + 12 + size > u.length || code === 0x74524e53) return false; // tRNS
    if (code === 0x49444154) return true; // PNG requires transparency data before IDAT.
    start += size + 12;
  }
  return false;
}

export function knownOpaqueMap(map: Texture): boolean {
  return opaqueSources.has(map.source);
}

/** Certify only the already decoded, content-addressed embedded images bound to vehicle baseColor. */
export async function certifyVehicleMaps(scene: Object3D, parser: GLTFParser): Promise<void> {
  const maps = new Set<Texture>();
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material.map instanceof Texture) maps.add(material.map);
    }
  });
  await Promise.all([...maps].map(async map => {
    const index = parser.associations.get(map)?.textures;
    if (index === undefined) return;
    const def = parser.json.textures[index];
    if (def?.extensions) return; // A loader extension can substitute a different image.
    const image = parser.json.images?.[def?.source];
    if (image?.bufferView === undefined) return;
    const encoded: ArrayBuffer = await parser.getDependency('bufferView', image.bufferView);
    if (encodedMapIsOpaque(encoded, image.mimeType)) opaqueSources.add(map.source);
  }));
}
