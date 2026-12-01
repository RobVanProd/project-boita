import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import { seededRandom } from '../core/random';
import { buildLeafMipChain } from './alpha-mips';

export const LEAF_ALPHA_THRESHOLD = .28;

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
  const pixels = new Uint8Array(ctx.getImageData(0, 0, 512, 512).data);
  const chain = buildLeafMipChain({data: pixels, width: 512, height: 512}, LEAF_ALPHA_THRESHOLD);
  const texture = new DataTexture(chain.mipmaps[0].data, 512, 512);
  texture.name = broad ? 'Original sea grape leaf cluster' : 'Original live oak twig cluster';
  texture.mipmaps = chain.mipmaps;
  texture.generateMipmaps = false; texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter;
  texture.flipY = true; texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8; texture.needsUpdate = true;
  texture.userData.alphaCoverage = {
    referenceCoverage: chain.referenceCoverage, threshold: chain.alphaThreshold,
    terminalMipSize: 2, reports: chain.reports,
    method: 'RGB edge dilation, linear-light mip filtering, bilinear alpha-cutout coverage correction; 2×2 terminal mip',
  };
  return texture;
}
