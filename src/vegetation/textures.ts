import { CanvasTexture, type DataTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { seededRandom } from '../core/random';
import { createLeafDataTexture } from './leaf-data-texture';

export const LEAF_ALPHA_THRESHOLD = .28;

/** Long split plates of oak bark, repeated continuously over the trunk and scaffold limbs. */
export function createOakBarkTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d')!, rng = seededRandom(82643);
  ctx.fillStyle = '#beb9a8'; ctx.fillRect(0, 0, 256, 256); ctx.lineJoin = ctx.lineCap = 'round';
  for (let i = 0; i < 430; i++) {
    const x = rng() * 256, y = rng() * 256, length = 5 + rng() ** 2 * 68;
    const width = .7 + rng() ** 2 * 4, turn = (rng() - .5) * 9, split = (rng() - .5) * 8;
    const opacity = .14 + rng() * .36;
    // Draw the fissure and its raised edge into the neighbouring wrap periods too.
    for (const dx of (x < 10 ? [0, 256] : x > 246 ? [0, -256] : [0])) {
      for (const dy of (y + length + width > 256 ? [0, -256] : y < width ? [0, 256] : [0])) {
        for (let edge = 0; edge <= 1; edge++) {
          const u = x + dx + edge * width * .85, v = y + dy;
          ctx.strokeStyle = edge ? 'rgba(238,231,205,.32)' : 'rgba(51,50,43,' + opacity + ')';
          ctx.lineWidth = edge ? width * .60 : width;
          ctx.beginPath(); ctx.moveTo(u, v);
          ctx.bezierCurveTo(u + turn * .4, v + length * .24, u + turn + split, v + length * .38, u + turn, v + length * .63);
          ctx.lineTo(u + split, v + length); ctx.stroke();
        }
      }
    }
  }
  const map = new CanvasTexture(canvas); map.name = 'Original fissured live oak bark';
  map.wrapS = map.wrapT = RepeatWrapping; map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return map;
}

/** Original neutral albedo/opacity: individual small leaves on a branching twig. */
export function createLeafClusterTexture(seed: number, broad = false): DataTexture | null {
  if (typeof document === 'undefined') return null;
  const random = seededRandom(seed);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(129,124,100,.96)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(250, 488); ctx.bezierCurveTo(214, 310, 298, 207, 255, 32); ctx.stroke();
  const twigPoints: { x: number; y: number; angle: number; length: number; width: number }[] = [];
  const count = broad ? 29 : 48;
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random());
    const x = 256 + Math.cos(a) * r * 181;
    const y = 250 + Math.sin(a) * r * 185;
    const anchorY = Math.min(465, y + 40 + random() * 90);
    ctx.lineWidth = 1.3 + random() * 1.3;
    ctx.beginPath(); ctx.moveTo(251 + Math.sin(anchorY * .018) * 14, anchorY); ctx.quadraticCurveTo((x + 251) / 2, y + 28, x, y); ctx.stroke();
    twigPoints.push({x, y, angle: a - Math.PI / 2 + (random() - .5), length: broad ? 86 + random() * 24 : 70 + random() * 28, width: broad ? 65 + random() * 18 : 34 + random() * 15});
  }
  for (const leaf of twigPoints) {
    const tone = 202 + random() * 51;
    ctx.save(); ctx.translate(leaf.x, leaf.y); ctx.rotate(leaf.angle);
    ctx.fillStyle = `rgb(${tone},${Math.min(255, tone + 3)},${Math.max(0, tone - 8)})`;
    const length = leaf.length, w = leaf.width;
    ctx.beginPath(); ctx.moveTo(0, length * .46);
    ctx.bezierCurveTo(-w * .65, length * .20, -w * .48, -length * .31, 0, -length * .54);
    ctx.bezierCurveTo(w * .48, -length * .31, w * .65, length * .2, 0, length * .46); ctx.fill();
    ctx.strokeStyle = 'rgba(125,135,110,.30)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(0, length * .44); ctx.lineTo(0, -length * .46); ctx.stroke();
    ctx.lineWidth = .65;
    for (let k = -2; k <= 2; k++) {
      const y = k * length * .13;
      ctx.beginPath(); ctx.moveTo(0, y + 7); ctx.lineTo(-w * .30, y - 6); ctx.moveTo(0, y + 7); ctx.lineTo(w * .30, y - 6); ctx.stroke();
    }
    ctx.restore();
  }
  return coverageTexture(ctx, broad ? 'Original sea grape leaf cluster' : 'Original live oak twig cluster');
}

/** Pairs of tapered, variably split pinnae projected onto a pleated curved frond. */
export function createPalmFrondTexture(): DataTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!, random = seededRandom(51429);
  for (const side of [-1, 1]) {
    const phase = random() * Math.PI * 2, tear = 12 + Math.floor(random() * 23);
    for (let i = 0; i < 49; i++) {
      // Nearby pinnae share their insertion angle, with a few adjacent
      // storm-shortened blades rather than a regular sawtooth margin.
      const y = 495 - i * 9.8 + (random() - .5) * 4;
      const exposure = Math.sin(i * .28 + phase) * .5 + .5;
      const damage = Math.abs(i - tear) < 2 ? .48 + random() * .22 : 1;
      const width = (170 + 36 * exposure + random() * 36) * damage;
      const tip = 256 + side * width;
      const sweep = 13 + exposure * 35 + random() * 12, span = 7.5 + random() * 6.3;
      const tone = Math.round(175 + 56 * random());
      const warmth = Math.round(8 + 22 * exposure + (1 - damage) * 40);
      const pigment = ctx.createLinearGradient(256, y, tip, y - sweep);
      pigment.addColorStop(0, `rgb(${tone-19},${tone-14},${tone-31})`);
      pigment.addColorStop(.56, `rgb(${tone},${tone+3},${tone-10})`);
      pigment.addColorStop(1, `rgb(${Math.min(255,tone+20)},${tone+6},${tone-warmth})`);
      ctx.fillStyle = pigment;
      ctx.beginPath(); ctx.moveTo(256 - side * 1.5, y + span * .4);
      ctx.bezierCurveTo(256 + side * width * .36, y - 2, tip - side * 38, y - sweep + 1, tip, y - sweep - 7);
      ctx.bezierCurveTo(tip - side * 26, y - sweep + 7, 256 + side * width * .48, y + 8, 256 - side, y + span);
      ctx.closePath(); ctx.fill();
      // A folded upper edge has a narrow lighter face on an otherwise dark rachis.
      ctx.strokeStyle = 'rgba(235,235,213,.52)'; ctx.lineWidth = 1.0;
      ctx.beginPath(); ctx.moveTo(256, y + span * .49);
      ctx.quadraticCurveTo(256 + side * width * .50, y + .7, tip - side * 4, y - sweep - 5); ctx.stroke();
    }
  }
  ctx.fillStyle = '#c6c6a4';
  ctx.beginPath(); ctx.moveTo(253, 511); ctx.lineTo(256, 1); ctx.lineTo(259, 511); ctx.fill();
  return coverageTexture(ctx, 'Original coastal palm frond');
}

function coverageTexture(ctx: CanvasRenderingContext2D, name: string) {
  const pixels = new Uint8Array(ctx.getImageData(0, 0, 512, 512).data);
  const texture = createLeafDataTexture({data: pixels, width: 512, height: 512}, LEAF_ALPHA_THRESHOLD, true);
  texture.name = name;
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}
