import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { DataTexture, Texture } from 'three';
import { PNG } from 'pngjs';
import { readTextureMean } from '../scripts/irradiance-texture-mean';
import { buildLeafMipChain, dilateLeafRgb, downsampleLeafMip } from '../src/vegetation/alpha-mips';
import type { RgbaMip } from '../src/vegetation/alpha-mips';
import { createLeafDataTexture } from '../src/vegetation/leaf-data-texture';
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

test('released photographic sprig mip strip preserves its four-spray area through the terminal level', () => {
  const root = 'public/assets/vegetation/station-oak/';
  const base = PNG.sync.read(readFileSync(root+'sprigs.png'));
  const strip = PNG.sync.read(readFileSync(root+'sprig-mips.png'));
  const reference = projectedCoverage(base, LEAF_ALPHA_THRESHOLD);
  let row = 0, width = base.width / 2;
  assert.equal(strip.width, width);
  while (row < strip.height) {
    assert.ok(width >= 4 && row+width <= strip.height);
    const data = new Uint8Array(4*width*width);
    for(let y=0;y<width;y++) {
      const start=4*(row+y)*strip.width;
      data.set(strip.data.subarray(start,start+4*width),4*y*width);
    }
    assert.ok(Math.abs(projectedCoverage({data,width,height:width},LEAF_ALPHA_THRESHOLD)-reference)<.02);
    row+=width;
    width/=2;
  }
  assert.equal(width,2);
});

test('real oak and sea grape retain projected cutout area through minification', () => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {value: {createElement: () => createCanvas(1, 1)}, configurable: true});
  try {
    for (const [seed, broad] of [[51017, false], [51018, true]] as const) {
      const texture = createLeafClusterTexture(seed, broad)!;
      assert.equal(texture.generateMipmaps, false);
      assert.equal(texture.isDataTexture, true);
      assert.equal(texture.flipY, false);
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

test('authored leaf mips and the exported base preserve the intended UV row order', () => {
  const width = 13, height = 9;
  const input = Uint8Array.from({length: width * height * 4}, (_, i) => (i * 11 + Math.floor(i / 4)) % 256);
  const base = {width, height, data: input.slice()};
  const expected = buildLeafMipChain(base, .28);
  for (const flipSourceRows of [true, false]) {
    const texture = createLeafDataTexture(base, .28, flipSourceRows);
    assert.equal(texture.flipY, false);
    assert.equal(texture.userData.alphaCoverage.sourceFlipY, flipSourceRows);
    const levels = texture.mipmaps as RgbaMip[];
    assert.equal(texture.image.data, levels[0].data);
    assert.deepEqual(texture.userData.alphaCoverage.reports, expected.reports);
    assert.deepEqual(base.data, input);
    for (const [lod, {data, width, height}] of levels.entries()) {
      const stride = width * 4;
      for (let y = 0; y < height; y++) {
        const sourceY = flipSourceRows ? height - 1 - y : y;
        assert.deepEqual(data.subarray(y * stride, (y + 1) * stride),
          expected.mipmaps[lod].data.subarray(sourceY * stride, (sourceY + 1) * stride));
      }
    }
    texture.dispose();
  }
});

test('the irradiance bake samples the same source texels in either equivalent PNG serialization', () => {
  const width = 303, height = 258, top = new PNG({width, height}), bottom = new PNG({width, height});
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const rgba = [x % 256, y % 256, (x + y) % 256, y % 5 < 2 ? 255 : 0];
    top.data.set(rgba, (y * width + x) * 4);
    bottom.data.set(rgba, ((height - y - 1) * width + x) * 4);
  }
  const a = new DataTexture(PNG.sync.read(PNG.sync.write(top)).data, width, height);
  const b = new DataTexture(PNG.sync.read(PNG.sync.write(bottom)).data, width, height);
  assert.notDeepEqual(readTextureMean(a, .28), readTextureMean(b, .28), 'raw row-zero decimation must detect this fixture');
  for (const sourceFlipY of [false, true]) {
    a.flipY = sourceFlipY; b.flipY = !sourceFlipY;
    b.userData.alphaCoverage = {sourceFlipY};
    assert.deepEqual(readTextureMean(a, 0), readTextureMean(b, 0));
    assert.deepEqual(readTextureMean(a, .28), readTextureMean(b, .28));
  }
  a.dispose(); b.dispose();
});

test('released station oak field uses the decoded photographic cutout at the native material threshold', async () => {
  const provenance = JSON.parse(readFileSync('public/assets/lighting/provenance.json','utf8'));
  const leaf = provenance.inputs.stationOak.find((r: {name:string}) => r.name === 'Coastal live oak: leaves');
  assert.equal(leaf.source, 'public/assets/vegetation/station-oak/sprigs.png');
  assert.equal(leaf.cutoff, LEAF_ALPHA_THRESHOLD);
  const bytes = readFileSync(leaf.source);
  assert.equal(provenance.inputs.fileSha256[leaf.source], createHash('sha256').update(bytes).digest('hex'));
  const source = await loadImage(bytes);
  const ctx = createCanvas(source.width, source.height).getContext('2d');
  ctx.drawImage(source, 0, 0);
  const tex = new DataTexture(Uint8Array.from(ctx.getImageData(0, 0, source.width, source.height).data), source.width, source.height);
  assert.deepEqual(readTextureMean(tex, LEAF_ALPHA_THRESHOLD), leaf.mean);
  assert.ok(leaf.mean.alpha > .1 && leaf.mean.alpha < .3);
  assert.throws(() => readTextureMean(new Texture(), LEAF_ALPHA_THRESHOLD), /Missing decoded irradiance map/);
  tex.dispose();
});

test('linear metalness uses the blue response channel without pigment decoding',()=>{
  const mask = new DataTexture(new Uint8Array([255,0,64,255,0,255,192,255]),2,1);
  assert.equal(readTextureMean(mask,0,'data').color[2],128/255);
  assert.ok(readTextureMean(mask,0).color[2]<.30);
});
