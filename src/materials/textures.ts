import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
const cache = new Map<string, Texture>();
const loader = new TextureLoader();
const pending: Promise<unknown>[] = [];
const failed: string[] = [];
export function materialTexture(asset: string, channel: 'diff' | 'nor_gl' | 'rough'): Texture {
  const url = `/assets/pbr/${asset}_${channel}_1k.jpg`;
  const existing = cache.get(url);
  if (existing) return existing;
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  pending.push(promise);
  const tex = loader.load(url, () => resolve(), undefined, () => { failed.push(url); resolve(); });
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  if (channel === 'diff') tex.colorSpace = SRGBColorSpace;
  cache.set(url, tex);
  return tex;
}
export const awaitTextures = () => Promise.all(pending);
export const textureFailures = () => [...failed];
export const textureInventory = () => [...cache.entries()].map(([url, texture]) => {const image=texture.image as {width?:number,height?:number}|undefined;return {url, width: image?.width ?? null, height: image?.height ?? null, colorSpace: texture.colorSpace};});
