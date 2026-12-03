import { Material, Mesh, MeshStandardMaterial, Object3D, Texture } from 'three';

const samplingProperties = [
  'mapping', 'channel', 'wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy',
  'format', 'internalFormat', 'type', 'rotation', 'matrixAutoUpdate', 'generateMipmaps',
  'premultiplyAlpha', 'flipY', 'unpackAlignment', 'colorSpace',
] as const;

function sameOcclusionMap(a: Texture, b: Texture) {
  return a.constructor === b.constructor && a.source === b.source
    && a.offset.equals(b.offset) && a.repeat.equals(b.repeat) && a.center.equals(b.center)
    && a.matrix.equals(b.matrix) && samplingProperties.every(key => a[key] === b[key]);
}

/** GLTFLoader creates a separate UV1 texture object for each use of the imported AO image. */
export function shareCarConceptOcclusion(scenes: Object3D[]) {
  const materials = new Set<Material>();
  for (const scene of scenes) scene.traverse(object => {
    if (object instanceof Mesh) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
      }
    }
  });

  const canonical: Texture[] = [];
  const duplicates = new Set<Texture>();
  for (const material of materials) {
    if (!(material instanceof MeshStandardMaterial)) continue;
    const texture = material.aoMap;
    if (texture?.name !== 'Occlusion.jpg' || texture.channel !== 1 || texture.mipmaps?.length
      || texture.updateRanges.length || texture.isRenderTargetTexture || texture.isArrayTexture) continue;
    const match = canonical.find(candidate => sameOcclusionMap(candidate, texture));
    if (!match) canonical.push(texture);
    else if (texture !== match) {
      material.aoMap = match;
      duplicates.add(texture);
    }
  }
  // A glTF extension or a second material slot may still sample an AO clone.
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof Texture) duplicates.delete(value);
    }
  }
  for (const texture of duplicates) texture.dispose();
}
