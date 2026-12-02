import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { buildLeafMipChain, type RgbaMip } from './alpha-mips';

export function createLeafDataTexture(base: RgbaMip, cutoff: number, flipSourceRows: boolean): DataTexture {
  const chain = buildLeafMipChain(base, cutoff);
  if (flipSourceRows) {
    // r181's WebGPU DataTexture flip targets level zero even during higher-level
    // uploads. Store every authored level in UV order, including the exported base.
    for (const mip of chain.mipmaps) {
      const stride = mip.width * 4;
      const row = new Uint8Array(stride);
      for (let y = 0; y < Math.floor(mip.height / 2); y++) {
        const top = y * stride, bottom = (mip.height - 1 - y) * stride;
        row.set(mip.data.subarray(top, top + stride));
        mip.data.copyWithin(top, bottom, bottom + stride);
        mip.data.set(row, bottom);
      }
    }
  }
  const texture = new DataTexture(chain.mipmaps[0].data, base.width, base.height);
  texture.flipY = false;
  texture.mipmaps = chain.mipmaps;
  texture.generateMipmaps = false;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.userData.alphaCoverage = {
    referenceCoverage: chain.referenceCoverage, threshold: cutoff, reports: chain.reports,
    sourceFlipY: flipSourceRows,
    terminalMipSize: 2,
    method: 'RGB edge dilation, linear-light mip filtering, bilinear alpha-cutout coverage correction; 2×2 terminal mip',
  };
  texture.needsUpdate = true;
  return texture;
}
