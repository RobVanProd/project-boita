import type { Texture } from 'three';
import type { Triple } from '../src/atmosphere/irradiance-bake';

const linear = Float64Array.from({length: 256}, (_, i) =>
  i <= 10 ? i / 255 / 12.92 : ((i / 255 + .055) / 1.055) ** 2.4);
const dataValue = Float64Array.from({length: 256}, (_, i) => i / 255);
export type TextureMean = {color: Triple; alpha: number};

export function readTextureMean(map: Texture, cutoff: number, encoding: 'srgb' | 'data' = 'srgb'): TextureMean {
  const decode = encoding === 'srgb' ? linear : dataValue;
  const image = map.image as {
    width: number; height: number; data?: Uint8Array;
    getContext?: (name: '2d') => CanvasRenderingContext2D | null;
  };
  if (!image?.width || !image.height) throw Error('Missing decoded irradiance map '+(map.userData.bakeSource??map.name));
  const {width, height} = image;
  const pixels = ArrayBuffer.isView(image.data) ? image.data : image.getContext?.('2d')?.getImageData(0, 0, width, height).data;
  if (!pixels || pixels.length !== width * height * 4) throw Error('Missing RGBA pixels for irradiance map '+(map.userData.bakeSource??map.name));

  // Retain the original UV origin of the sparse sample grid. A procedural atlas
  // can encode its source flip in the upload bytes; glTF uses the other UV origin.
  const sourceFlipY = map.userData.alphaCoverage?.sourceFlipY ?? map.flipY;
  const reverseRows = sourceFlipY !== map.flipY;
  const step = encoding === 'data' ? 1 : Math.max(1, Math.floor(Math.sqrt(width * height) / 100));
  let r = 0, g = 0, b = 0, visible = 0, total = 0;
  for (let y = 0; y < height; y += step) {
    const row = reverseRows ? height - 1 - y : y;
    for (let x = 0; x < width; x += step) {
      total++;
      const i = (row * width + x) * 4;
      if (pixels[i + 3] / 255 < cutoff) continue;
      visible++;
      r += decode[pixels[i]]; g += decode[pixels[i + 1]]; b += decode[pixels[i + 2]];
    }
  }
  return {color: [r / (visible || 1), g / (visible || 1), b / (visible || 1)], alpha: visible / total};
}
