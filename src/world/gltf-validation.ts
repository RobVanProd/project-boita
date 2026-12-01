import type { Texture } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

/** Three's browser loader resolves a failed image dependency to null; never treat that as a ready asset. */
export async function assertRequiredGLTFTextures(gltf: GLTF, label: string): Promise<void> {
  const json = gltf.parser.json, required = new Set<number>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'extras') continue;
      if (key.endsWith('Texture') && child && typeof child === 'object' && 'index' in child && typeof child.index === 'number') required.add(child.index);
      else visit(child);
    }
  };
  visit(json.materials);
  await Promise.all([...required].map(async index => {
    const definition = json.textures?.[index], image = json.images?.[definition?.source];
    const uri = image?.uri ?? `texture ${index}`;
    const texture = await gltf.parser.getDependency('texture', index) as Texture | null;
    if (!texture?.isTexture) throw new Error(`${label}: required texture could not load: ${uri}`);
    const pixels = texture.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined;
    const width = pixels?.width ?? pixels?.naturalWidth ?? 0, height = pixels?.height ?? pixels?.naturalHeight ?? 0;
    if (!(width > 0 && height > 0)) throw new Error(`${label}: required texture has no decoded pixels: ${uri}`);
  }));
}
