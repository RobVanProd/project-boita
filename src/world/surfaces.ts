import { CanvasTexture, Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, NoColorSpace, type Texture } from 'three';
import { seededRandom } from '../core/random';

/** Original procedural material maps. Grain is physical-scale microdetail; wear is authored separately. */
export function surfaceTexture(kind: 'asphalt' | 'wood' | 'concrete' | 'siding' | 'metal', seed = 812): { color: Texture; roughness: Texture; bump: Texture } {
  const size = 512;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  const rng = seededRandom(seed);
  const palettes = { asphalt: [103, 103, 99], wood: [127, 112, 86], concrete: [166, 163, 151], siding: [218, 213, 192], metal: [116, 136, 125] };
  const base = palettes[kind];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    let d = (rng() - .5) * (kind === 'asphalt' ? 19 : kind === 'concrete' ? 11 : 6);
    if (kind === 'wood') d += Math.sin(x * .31 + Math.sin(y * .016) * 1.8) * 5 + Math.sin(x * 1.9 + Math.sin(y * .011)) * 3;
    // Board edges are geometry at 0.21m spacing. Do not add a second, conflicting painted stripe grid.
    if (kind === 'siding') d += Math.sin(x * .027 + y * .004) * 1.4;
    if (kind === 'asphalt' && rng() > .991) d += 23;
    for (let c = 0; c < 3; c++) image.data[i + c] = Math.max(0, Math.min(255, base[c] + d));
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  if (kind === 'wood') {
    context.strokeStyle = 'rgba(55,46,31,.13)'; context.lineWidth = 1;
    for (let i = 0; i < 120; i++) {
      const x = rng() * size; context.beginPath(); context.moveTo(x, 0);
      for (let y = 0; y <= size; y += 16) context.lineTo(x + Math.sin(y * .023 + i) * 1.8, y);
      context.stroke();
    }
  }
  const roughCanvas = document.createElement('canvas'); roughCanvas.width = roughCanvas.height = size;
  const rc = roughCanvas.getContext('2d')!; rc.fillStyle = kind === 'metal' ? '#999999' : kind === 'asphalt' ? '#d0d0d0' : '#dddddd'; rc.fillRect(0, 0, size, size);
  const make = (source: HTMLCanvasElement, color: boolean) => {
    const texture = new CanvasTexture(source); texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.colorSpace = color ? SRGBColorSpace : NoColorSpace; texture.anisotropy = 8; return texture;
  };
  return { color: make(canvas, true), roughness: make(roughCanvas, false), bump: make(canvas, false) };
}

export function surfaceMaterial(kind: 'asphalt' | 'wood' | 'concrete' | 'siding' | 'metal', options: { color?: number; roughness?: number; seed?: number; bumpScale?: number } = {}): MeshStandardMaterial {
  const maps = surfaceTexture(kind, options.seed);
  const material = new MeshStandardMaterial({ color: options.color ?? 0xffffff, map: maps.color, bumpMap: maps.bump, bumpScale: options.bumpScale ?? (kind === 'wood' ? .022 : .009), roughnessMap: maps.roughness, roughness: options.roughness ?? .92, metalness: kind === 'metal' ? .55 : 0 });
  material.name = `original-${kind}`;
  material.userData.provenance = 'Original deterministic procedural texture; no photographic or game assets.';
  return material;
}

export function signTexture(title: string, subtitle: string, background = '#e7e0c8', foreground = '#264c49', ratio = 4): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = Math.round(1024 / ratio);
  const c = canvas.getContext('2d')!;
  c.fillStyle = background; c.fillRect(0, 0, canvas.width, canvas.height);
  c.strokeStyle = foreground; c.lineWidth = 4; c.strokeRect(11, 11, canvas.width - 22, canvas.height - 22);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = foreground;
  c.font = `600 ${Math.round(canvas.height * .33)}px Georgia, serif`; c.fillText(title, 512, canvas.height * .40, 938);
  c.font = `500 ${Math.round(canvas.height * .13)}px Arial, sans-serif`; c.fillText(subtitle, 512, canvas.height * .76, 920);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8; return texture;
}

export function tintMaterial(material: MeshStandardMaterial, color: number): MeshStandardMaterial {
  const clone = material.clone(); clone.color = new Color(color); return clone;
}
