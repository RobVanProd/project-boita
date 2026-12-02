// Rebuild the upper hemispheres used by the sky and its reflection probe.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createCanvas } from '@napi-rs/canvas';
import { FloatType } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const records = [
  ['night', 'qwantani_moonrise_puresky', 'e3e8fc9c9ef82b6eb37279f494b13900'],
  ['dusk', 'industrial_sunset_puresky', '54457ed6fc7e0dcd7fcdcd0603892a7d'],
  ['sunset', 'kloppenheim_06_puresky', '590a829b3cf71216451655e601d542c6'],
  ['noon', 'kloofendal_48d_partly_cloudy_puresky', '2eba3a4d7eeb23cbfbeca364c97e7980'],
  ['overcast', 'kloofendal_overcast_puresky', '26462123fc5ce757a331553d05e4db37'],
  ['wet', 'kloofendal_38d_partly_cloudy_puresky', '38ee83ed18b97311af058e41056999ea'],
];
await mkdir('public/assets/sky', { recursive: true });
const manifest = {};
for (const [weather, id, md5] of records) {
  const url = `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/${id}_2k.hdr`;
  const response = await fetch(url);
  if (!response.ok) throw Error(`HTTP ${response.status}: ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('md5').update(bytes).digest('hex') !== md5) throw Error('Unexpected source bytes for ' + id);
  const { width, height, data } = new HDRLoader().setDataType(FloatType).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const rows = height / 2, level = new Float32Array(width * rows);
  let sunPixel = 0;
  for (let p = 0; p < level.length; p++) {
    const i = p * 4;
    level[p] = data[i] * .2126 + data[i + 1] * .7152 + data[i + 2] * .0722;
    if (level[p] > level[sunPixel]) sunPixel = p;
  }
  const exposure = .68 / level.sort()[Math.floor(level.length * .5)];
  const surface = createCanvas(width, rows), ctx = surface.getContext('2d');
  const image = ctx.createImageData(width, rows);
  for (let p = 0; p < level.length; p++) {
    const i = p * 4;
    // Log encode linear radiance up to 7. Direct solar irradiance is supplied separately.
    for (let c = 0; c < 3; c++) image.data[i + c] = Math.round(255 * Math.log2(1 + Math.min(7, data[i + c] * exposure)) / 3);
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const png = await surface.encode('png');
  const path = `public/assets/sky/${id}.png`;
  await writeFile(path, png);
  manifest[weather] = { id, path, source: `https://polyhaven.com/a/${id}`, url, md5, license: 'CC0-1.0',
    sha256: createHash('sha256').update(png).digest('hex'), sunU: (sunPixel % width + .5) / width,
    elevation: Math.PI * (.5 - (Math.floor(sunPixel / width) + .5) / height) };
}
await writeFile('assets/skies.json', JSON.stringify(manifest, null, 2) + '\n');
