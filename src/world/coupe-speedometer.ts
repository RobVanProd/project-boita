import { CanvasTexture, DataTexture, RGBAFormat, UnsignedByteType, UVMapping, type Texture } from 'three';

// The Car Concept emissive atlas leaves this window for a three-digit speed readout.
const speedWindow = { left: 420, top: 38, width: 356, height: 158 };
const digitWidth = 102, digitHeight = 144, digitGap = 18;
const paths: readonly (readonly [number, number][])[] = [
  [[25, 133], [11, 119], [11, 25], [25, 11], [77, 11], [91, 25], [91, 119], [77, 133], [25, 133]],
  [[29, 34], [52, 11], [52, 133]],
  [[13, 30], [30, 11], [73, 11], [91, 29], [91, 52], [13, 117], [13, 133], [91, 133]],
  [[13, 11], [86, 11], [86, 56], [68, 71], [86, 85], [86, 117], [69, 133], [15, 133]],
  [[17, 11], [11, 84], [91, 84], [76, 84], [76, 133], [76, 11]],
  [[90, 11], [15, 11], [15, 67], [70, 67], [90, 86], [90, 113], [70, 133], [13, 133]],
  [[80, 11], [34, 11], [13, 32], [13, 111], [35, 133], [69, 133], [90, 112], [90, 87], [71, 67], [13, 67]],
  [[13, 11], [89, 11], [89, 29], [35, 133]],
  [[32, 72], [12, 51], [12, 30], [31, 11], [70, 11], [90, 30], [90, 51], [70, 72],
    [90, 91], [90, 113], [70, 133], [31, 133], [12, 113], [12, 91], [32, 72], [70, 72]],
  [[22, 133], [67, 133], [90, 111], [90, 32], [68, 11], [33, 11], [12, 32], [12, 57], [32, 78], [90, 78]],
];

export function createCoupeSpeedometer(source: Texture) {
  const image = source.image as HTMLImageElement | ImageBitmap | null;
  if (source.name !== 'Dash_E.jpg' || image?.width !== 1024 || image.height !== 256
    || source.mapping !== UVMapping || source.format !== RGBAFormat || source.type !== UnsignedByteType) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (source instanceof DataTexture) {
    const pixels = ctx.createImageData(image.width, image.height);
    if (!source.image.data || source.image.data.length !== pixels.data.length) return null;
    pixels.data.set(source.image.data);
    ctx.putImageData(pixels, 0, 0);
  } else {
    ctx.drawImage(image, 0, 0);
  }
  const texture = new CanvasTexture(canvas, source.mapping, source.wrapS, source.wrapT,
    source.magFilter, source.minFilter, source.format, source.type, source.anisotropy);
  texture.name = 'BIOTA coupe dashboard emissive';
  texture.colorSpace = source.colorSpace;
  texture.flipY = source.flipY;
  texture.channel = source.channel;
  texture.generateMipmaps = source.generateMipmaps;
  texture.premultiplyAlpha = source.premultiplyAlpha;
  texture.unpackAlignment = source.unpackAlignment;
  texture.offset.copy(source.offset);
  texture.repeat.copy(source.repeat);
  texture.center.copy(source.center);
  texture.rotation = source.rotation;
  texture.matrixAutoUpdate = source.matrixAutoUpdate;
  texture.matrix.copy(source.matrix);

  let displayed = 0;
  return {
    texture,
    setSpeed(metresPerSecond: number) {
      const kmh = Math.min(999, Math.max(0, Math.round(metresPerSecond * 3.6)));
      if (kmh === displayed) return;
      displayed = kmh;
      const digits = String(kmh);
      const width = digits.length * (digitWidth + digitGap) - digitGap;
      const left = speedWindow.left + (speedWindow.width - width) / 2;
      const top = speedWindow.top + (speedWindow.height - digitHeight) / 2;
      ctx.fillStyle = '#000';
      ctx.fillRect(speedWindow.left, speedWindow.top, speedWindow.width, speedWindow.height);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 16;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 0; i < digits.length; i++) {
        const path = paths[Number(digits[i])];
        const x = left + i * (digitWidth + digitGap);
        ctx.beginPath();
        ctx.moveTo(x + path[0][0], top + path[0][1]);
        for (const [dx, dy] of path.slice(1)) ctx.lineTo(x + dx, top + dy);
        ctx.stroke();
      }
      texture.needsUpdate = true;
    },
  };
}
