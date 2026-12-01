export interface RgbaMip { data: Uint8Array; width: number; height: number }
export interface AlphaMipReport {
  width: number; height: number; scale: number;
  rawCoverage: number; correctedCoverage: number; meanAlpha: number;
}
export interface CoverageMipChain {
  mipmaps: RgbaMip[];
  referenceCoverage: number;
  alphaThreshold: number;
  reports: AlphaMipReport[];
}

const linearLut = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});
const toSrgbByte = (c: number) => Math.round(Math.max(0, Math.min(1, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)) * 255);

/** Preserve alpha; extend neighbouring opaque albedo into transparent texels. */
export function dilateLeafRgb(input: RgbaMip): RgbaMip {
  const {width, height} = input, count = width * height;
  const data = input.data.slice(), known = new Uint8Array(count), queue = new Uint32Array(count);
  let head = 0, tail = 0;
  for (let i = 0; i < count; i++) if (data[i * 4 + 3] >= 128) { known[i] = 1; queue[tail++] = i; }
  if (!tail) for (let i = 0; i < count; i++) if (data[i * 4 + 3] > 0) { known[i] = 1; queue[tail++] = i; }
  const push = (from: number, to: number) => {
    if (known[to]) return;
    known[to] = 1; queue[tail++] = to;
    for (let c = 0; c < 3; c++) data[to * 4 + c] = data[from * 4 + c];
  };
  while (head < tail) {
    const index = queue[head++], x = index % width, y = Math.floor(index / width);
    if (x) push(index, index - 1); if (x + 1 < width) push(index, index + 1);
    if (y) push(index, index - width); if (y + 1 < height) push(index, index + width);
  }
  return { data, width, height };
}

/** Texture hardware filters sRGB albedo in linear light; reproduce that here. */
export function downsampleLeafMip(input: RgbaMip): RgbaMip {
  const width = Math.max(1, Math.floor(input.width / 2)), height = Math.max(1, Math.floor(input.height / 2));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const indices = [
      ((y * 2) * input.width + x * 2) * 4,
      ((y * 2) * input.width + Math.min(input.width - 1, x * 2 + 1)) * 4,
      ((Math.min(input.height - 1, y * 2 + 1)) * input.width + x * 2) * 4,
      ((Math.min(input.height - 1, y * 2 + 1)) * input.width + Math.min(input.width - 1, x * 2 + 1)) * 4,
    ];
    const out = (y * width + x) * 4;
    for (let c = 0; c < 3; c++) data[out + c] = toSrgbByte(indices.reduce((sum, index) => sum + linearLut[input.data[index + c]], 0) / 4);
    data[out + 3] = Math.round(indices.reduce((sum, index) => sum + input.data[index + 3], 0) / 4);
  }
  return { data, width, height };
}

function filteredAlpha(input: RgbaMip, u: number, v: number, scale: number): number {
  const x = u * input.width - .5, y = v * input.height - .5;
  const floorX = Math.floor(x), floorY = Math.floor(y), tx = x - floorX, ty = y - floorY;
  const x0 = Math.max(0, Math.min(input.width - 1, floorX)), x1 = Math.max(0, Math.min(input.width - 1, floorX + 1));
  const y0 = Math.max(0, Math.min(input.height - 1, floorY)), y1 = Math.max(0, Math.min(input.height - 1, floorY + 1));
  const alpha = (px: number, py: number) => Math.min(1, input.data[(py * input.width + px) * 4 + 3] / 255 * scale);
  return (alpha(x0, y0) * (1 - tx) + alpha(x1, y0) * tx) * (1 - ty)
    + (alpha(x0, y1) * (1 - tx) + alpha(x1, y1) * tx) * ty;
}

/** Visible projected area under bilinear sampling, not merely nonzero texels. */
export function measureLeafCoverage(input: RgbaMip, threshold: number, samples = 257, scale = 1): number {
  let covered = 0;
  for (let y = 0; y < samples; y++) for (let x = 0; x < samples; x++) {
    if (filteredAlpha(input, (x + .5) / samples, (y + .5) / samples, scale) > threshold) covered++;
  }
  return covered / (samples * samples);
}

function correctCoverage(input: RgbaMip, target: number, threshold: number): {mip: RgbaMip; scale: number} {
  if (target === 0 || target === 1) return {mip: input, scale: 1};
  let lo = 0, hi = 8, bestScale = 1, bestError = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 14; i++) {
    const scale = (lo + hi) / 2, coverage = measureLeafCoverage(input, threshold, 193, scale);
    const error = Math.abs(coverage - target);
    if (error < bestError) { bestError = error; bestScale = scale; }
    if (coverage < target) lo = scale; else hi = scale;
  }
  // Quantize exactly the bytes that WebGPU will sample, then select the best
  // nearby scale. This prevents a float-only fitter from overstating its result.
  let bestMip: RgbaMip = input, quantizedError = Number.POSITIVE_INFINITY;
  const candidateCenter = bestScale;
  for (const offset of [-.004, -.002, 0, .002, .004]) {
    const scale = Math.max(0, candidateCenter + offset), data = input.data.slice();
    for (let p = 3; p < data.length; p += 4) data[p] = Math.min(255, Math.round(data[p] * scale));
    const candidate = {data, width: input.width, height: input.height};
    const error = Math.abs(measureLeafCoverage(candidate, threshold) - target);
    if (error < quantizedError) { quantizedError = error; bestMip = candidate; bestScale = scale; }
  }
  return {mip: bestMip, scale: bestScale};
}

export function buildLeafMipChain(base: RgbaMip, threshold = .28): CoverageMipChain {
  if (!Number.isInteger(base.width) || !Number.isInteger(base.height) || base.width < 2 || base.height < 2 || base.data.length !== base.width * base.height * 4) throw new Error('Leaf mip input must be a complete RGBA image at least 2×2.');
  if (!(threshold > 0 && threshold < 1)) throw new Error('Leaf alpha threshold must be between 0 and 1.');
  let raw = dilateLeafRgb(base);
  const referenceCoverage = measureLeafCoverage(raw, threshold, Math.max(257, Math.max(base.width, base.height) * 2));
  const mipmaps: RgbaMip[] = [raw], reports: AlphaMipReport[] = [];
  const report = (uncorrected: RgbaMip, corrected: RgbaMip, scale: number) => {
    let sum = 0; for (let p = 3; p < uncorrected.data.length; p += 4) sum += uncorrected.data[p] / 255;
    reports.push({width: raw.width, height: raw.height, scale, rawCoverage: measureLeafCoverage(uncorrected, threshold), correctedCoverage: measureLeafCoverage(corrected, threshold), meanAlpha: sum / (raw.width * raw.height)});
  };
  report(raw, raw, 1);
  while (raw.width > 2 && raw.height > 2) {
    raw = downsampleLeafMip(raw); // never feed corrected opacity back into filtering
    const corrected = correctCoverage(raw, referenceCoverage, threshold);
    mipmaps.push(corrected.mip); report(raw, corrected.mip, corrected.scale);
  }
  // A 1×1 hard cutout has only zero or full coverage; it cannot encode the target.
  // Keeping a 2×2 terminal mip preserves a spatially varying silhouette instead.
  return {mipmaps, referenceCoverage, alphaThreshold: threshold, reports};
}
