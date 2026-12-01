import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { buildLeafMipChain, dilateLeafRgb, downsampleLeafMip } from '../src/vegetation/alpha-mips';
import type { RgbaMip } from '../src/vegetation/alpha-mips';
import { createLeafClusterTexture, LEAF_ALPHA_THRESHOLD } from '../src/vegetation/textures';

// Independent numerical integration of a minified cutout. It uses a different
// sample lattice and implementation from the mip fitter, so texel-count success
// cannot hide a failure under bilinear texture sampling.
function projectedCoverage(mip: RgbaMip, cutoff: number, samples = 509): number {
  let hits = 0;
  for (let py = 0; py < samples; py++) for (let px = 0; px < samples; px++) {
    const sx = (px + .37) / samples * mip.width - .5;
    const sy = (py + .61) / samples * mip.height - .5;
    const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    let alpha = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const x = Math.min(mip.width - 1, Math.max(0, ix + dx));
      const y = Math.min(mip.height - 1, Math.max(0, iy + dy));
      alpha += mip.data[(y * mip.width + x) * 4 + 3] / 255 * (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
    }
    if (alpha > cutoff) hits++;
  }
  return hits / (samples * samples);
}

test('real oak and sea grape retain projected cutout area through minification', () => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {value: {createElement: () => createCanvas(1, 1)}, configurable: true});
  try {
    for (const [seed, broad] of [[51017, false], [51018, true]] as const) {
      const texture = createLeafClusterTexture(seed, broad)!;
      assert.equal(texture.generateMipmaps, false);
      assert.equal(texture.isDataTexture, true);
      const levels = texture.mipmaps as RgbaMip[];
      assert.deepEqual(levels.map(m => m.width), [512, 256, 128, 64, 32, 16, 8, 4, 2]);
      const reference = projectedCoverage(levels[0], LEAF_ALPHA_THRESHOLD);
      assert.ok(reference > .25 && reference < .32, 'fixture must contain separate, sparse small leaves');
      for (const mip of levels) {
        assert.ok(Math.abs(projectedCoverage(mip, LEAF_ALPHA_THRESHOLD) - reference) < .018,
          `${broad ? 'sea grape' : 'oak'} ${mip.width}px projected area must remain within1.8percentage points`);
      }
      let raw = levels[0];
      while (raw.width > 1) raw = downsampleLeafMip(raw);
      assert.ok(Math.abs(projectedCoverage(raw, LEAF_ALPHA_THRESHOLD) - reference) > .20,
        'unmodified terminal mip must reproduce the measured zero/full coverage defect');
      texture.dispose();
    }
  } finally {
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('RGB edge dilation prevents dark fringes without expanding the leaf mask', () => {
  const data = new Uint8Array(8 * 8 * 4);
  for (let y = 3; y < 5; y++) for (let x = 3; x < 5; x++) data.set([180, 220, 125, 255], (y * 8 + x) * 4);
  const base = {data, width: 8, height: 8}, dilated = dilateLeafRgb(base);
  for (let i = 0; i < 64; i++) {
    assert.equal(dilated.data[i * 4 + 3], base.data[i * 4 + 3], 'dilation must not alter opacity');
    assert.deepEqual(Array.from(dilated.data.slice(i * 4, i * 4 + 3)), [180, 220, 125]);
  }
  for (const mip of buildLeafMipChain(base).mipmaps) for (let p = 0; p < mip.data.length; p += 4) {
    assert.ok(mip.data[p] >= 179 && mip.data[p + 1] >= 219 && mip.data[p + 2] >= 124, 'filtered albedo cannot include black transparent borders');
  }
});

test('leaf mip albedo filters in linear light instead of averaging sRGB bytes', () => {
  const base = {width: 2, height: 2, data: Uint8Array.from([0,0,0,255,255,255,255,255,0,0,0,255,255,255,255,255])};
  const mip = downsampleLeafMip(base);
  assert.ok(mip.data[0] >= 187 && mip.data[0] <= 188);
  assert.equal(mip.data[3], 255);
});
