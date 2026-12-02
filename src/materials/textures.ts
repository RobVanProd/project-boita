import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
const cache = new Map<string, Texture>();
const loader = new TextureLoader();
const pending: Promise<unknown>[] = [];
const failed: string[] = [];
export function materialTexture(asset: string, channel: 'diff' | 'nor_gl' | 'rough', size:'1k'|'2k'='1k'): Texture {
  const url = `/assets/pbr/${asset}_${channel}_${size}.jpg`;
  return loadMaterialTexture(url, channel === 'diff');
}
export function materialResponse(asset: string, size:'1k'|'2k'='1k'): Texture {
  return loadMaterialTexture(`/assets/surface-response/${asset}_${size}.png`, false);
}
export function serviceYardTexture(channel:'albedo'|'response'): Texture {
  const albedo=channel==='albedo';
  return loadMaterialTexture(`/assets/site-surfaces/service-yard-${channel}.${albedo?'jpg':'png'}`,albedo);
}
export function yardEdgeTexture(channel:'diff'|'nor_gl'|'rough'): Texture {
  return loadMaterialTexture(`/assets/site-surfaces/service-yard-edge-${channel}.jpg`,channel==='diff');
}
export function stationOakSprigTexture():Texture {
  return loadMaterialTexture('/assets/vegetation/station-oak/sprigs.png',true);
}
function loadMaterialTexture(url:string, srgb:boolean) {
  const existing = cache.get(url);
  if (existing) return existing;
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  pending.push(promise);
  const tex = loader.load(url, () => resolve(), undefined, () => { failed.push(url); resolve(); });
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = SRGBColorSpace;
  cache.set(url, tex);
  return tex;
}
export function trackTexturePreparation(work:Promise<void>) { pending.push(work); }
export const awaitTextures = () => Promise.all(pending);
export const textureFailures = () => [...failed];
export const textureInventory = () => [...cache.entries()].map(([url, texture]) => {const image=texture.image as {width?:number,height?:number}|undefined;return {url, width: image?.width ?? null, height: image?.height ?? null, colorSpace: texture.colorSpace};});
