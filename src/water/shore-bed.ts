import { BufferGeometry, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat } from 'three';
import type { WorldLayout } from '../core/types';

const spacing = .25, minZ = -320, maxZ = 320;
const height = (maxZ - minZ) / spacing + 1;

/** Elevation samples of the adaptive triangles submitted for the central beach. */
export function buildShoreBed(layout: WorldLayout, tiles: BufferGeometry[]) {
  let west = Infinity, east = -Infinity;
  for (let z = minZ; z <= maxZ; z += spacing) {
    const x = layout.shoreX(z);
    west = Math.min(west, x);
    east = Math.max(east, x);
  }
  const minX = Math.floor((west - 8) / spacing) * spacing;
  const width = Math.ceil((east + 10 - minX) / spacing) + 1;
  const values = new Float32Array(width * height).fill(NaN);

  for (const geometry of tiles) {
    const position = geometry.getAttribute('position'), index = geometry.index;
    const count = index?.count ?? position.count;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    if (box.max.x < minX || box.min.x > minX + (width - 1) * spacing || box.max.z < minZ || box.min.z > maxZ) continue;

    for (let i = 0; i < count; i += 3) {
      const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
      const ax = position.getX(a), ay = position.getY(a), az = position.getZ(a);
      const dx = position.getX(b) - ax, dz = position.getZ(b) - az, dy = position.getY(b) - ay;
      const ex = position.getX(c) - ax, ez = position.getZ(c) - az, ey = position.getY(c) - ay;
      const determinant = dx * ez - dz * ex;
      if (Math.abs(determinant) < 1e-10) continue;

      const loX = Math.max(0, Math.ceil((Math.min(ax, ax + dx, ax + ex) - minX) / spacing));
      const hiX = Math.min(width - 1, Math.floor((Math.max(ax, ax + dx, ax + ex) - minX) / spacing));
      const loZ = Math.max(0, Math.ceil((Math.min(az, az + dz, az + ez) - minZ) / spacing));
      const hiZ = Math.min(height - 1, Math.floor((Math.max(az, az + dz, az + ez) - minZ) / spacing));
      for (let j = loZ; j <= hiZ; j++) {
        for (let k = loX; k <= hiX; k++) {
          const x = minX + k * spacing - ax, z = minZ + j * spacing - az;
          const u = (x * ez - z * ex) / determinant, v = (dx * z - dz * x) / determinant;
          if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) values[j * width + k] = ay + dy * u + ey * v;
        }
      }
    }
  }
  const packed = Uint16Array.from(values, y => {
    if (!Number.isFinite(y)) throw Error('Missing graded shoreline triangle.');
    return DataUtils.toHalfFloat(y);
  });
  const texture = new DataTexture(packed, width, height, RedFormat, HalfFloatType);
  texture.name = 'Graded foreshore elevations';
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  function bed(x: number, z: number) {
    const u = Math.max(0, Math.min(width - 1 - 1e-7, (x - minX) / spacing));
    const v = Math.max(0, Math.min(height - 1 - 1e-7, (z - minZ) / spacing));
    const i = Math.floor(u), j = Math.floor(v), fu = u-i, fv = v-j, k = j*width+i;
    const low = values[k] * (1-fu) + values[k+1] * fu;
    const high = values[k+width] * (1-fu) + values[k+width+1] * fu;
    return low * (1-fv) + high * fv;
  }

  /** First dry triangle on the approach from open water at mean sea level. */
  function contact(z: number) {
    const coast = layout.shoreX(z);
    let waterX = coast + 4;
    for (let x = waterX - .2; x >= coast - 7; x -= .2) {
      if (bed(x,z) >= 0) {
        let dryX = x;
        for (let iteration = 0; iteration < 8; iteration++) {
          const middle = (dryX + waterX) / 2;
          if (bed(middle,z) >= 0) dryX = middle;
          else waterX = middle;
        }
        return (dryX + waterX) / 2;
      }
      waterX = x;
    }
    return coast;
  }
  return {texture, bed, contact, minX, minZ, width, height, spacing};
}
