import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
const cache = new Map<string, Texture>();
const loader = new TextureLoader();
const pending: Promise<unknown>[] = [];
const decoded = new WeakMap<Texture, Promise<void>>();
const failed: string[] = [];
let sprigMipPromise: Promise<void> | undefined;
export function materialTexture(asset: string, channel: 'diff' | 'nor_gl' | 'rough', size:'1k'|'2k'='1k'): Texture {
  const url = `/assets/pbr/${asset}_${channel}_${size}.jpg`;
  return loadMaterialTexture(url, channel === 'diff');
}
export function materialResponse(asset: string, size:'1k'|'2k'='1k'): Texture {
  return loadMaterialTexture(`/assets/surface-response/${asset}_${size}.png`, false);
}
export function workshopRoofTexture(channel:'pigment'|'normal'|'response'): Texture {
  const ext=channel==='normal'?'png':'jpg';
  return loadMaterialTexture('/assets/workshop/roof/'+channel+'.'+ext,channel==='pigment');
}
export function serviceYardPaintTexture(): Texture {
  return loadMaterialTexture('/assets/site-surfaces/service-yard-paint.png',false);
}
export function serviceYardTexture(channel:'albedo'|'response'): Texture {
  const albedo=channel==='albedo';
  return loadMaterialTexture(`/assets/site-surfaces/service-yard-${channel}.${albedo?'jpg':'png'}`,albedo);
}
export function yardEdgeTexture(channel:'diff'|'nor_gl'|'rough'): Texture {
  return loadMaterialTexture(`/assets/site-surfaces/service-yard-edge-${channel}.jpg`,channel==='diff');
}
export function skipperSkinTexture():Texture {
  return loadMaterialTexture('/assets/driver/skipper-skin.webp',true);
}
export function driverArmTexture():Texture {
  return loadMaterialTexture('/assets/driver/hand-albedo.jpg',true);
}
export function wakeCoverageTexture():Texture {
  return loadMaterialTexture('/assets/water/wake-coverage.png',false);
}
export function seaGrapeTexture():Texture {
  return loadMaterialTexture('/assets/vegetation/sea-grape/leaf.png',true);
}
export function stationOakSprigTexture():Texture {
  const texture = loadMaterialTexture('/assets/vegetation/station-oak/sprigs.png',true);
  if (!sprigMipPromise && typeof window !== 'undefined') {
    const url = '/assets/vegetation/station-oak/sprig-mips.png';
    sprigMipPromise = Promise.all([decoded.get(texture), loader.loadAsync(url)]).then(([, packed]) => {
      const source = packed.image as HTMLImageElement;
      const base = texture.image as HTMLImageElement;
      if (!base?.width || source.width * 2 !== base.width) throw Error('Invalid station sprig mip strip');
      const baseLevel = document.createElement('canvas');
      baseLevel.width = base.width; baseLevel.height = base.height;
      baseLevel.getContext('2d')!.drawImage(base, 0, 0);
      const levels: HTMLCanvasElement[] = [baseLevel];
      for (let y = 0, side = source.width; y < source.height; y += side, side /= 2) {
        if (side < 2 || y + side > source.height) throw Error('Truncated station sprig mip strip');
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = side;
        canvas.getContext('2d')!.drawImage(source, 0, y, side, side, 0, 0, side, side);
        levels.push(canvas);
      }
      texture.mipmaps = levels;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      packed.dispose();
    }).catch(() => { failed.push(url); });
    pending.push(sprigMipPromise);
  }
  return texture;
}
function loadMaterialTexture(url:string, srgb:boolean) {
  const existing = cache.get(url);
  if (existing) return existing;
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  pending.push(promise);
  const tex = loader.load(url, () => resolve(), undefined, () => { failed.push(url); resolve(); });
  decoded.set(tex, promise);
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
