import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, RGBAFormat, Vector3 } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom } from '../core/random';
import { footpathDistance } from '../world/footpath';
import { PlantGeometry } from './geometry';
import { grassCanGrow } from './grass';

const CELL_LENGTH = 32;
const SHADE_RADIUS = .38;
export const DUNE_VINE_SEED = 63921;

interface PointOnSand { x: number; z: number; y: number }

// Wide paired tips and a distal notch distinguish the plant from the round verge leaves.
const OUTLINE = [
  [0, 0], [-.34, .13], [-.48, .36], [-.51, .64], [-.42, .87], [-.25, 1], [-.12, .98], [0, .82],
  [.12, .98], [.25, 1], [.42, .87], [.51, .64], [.48, .36], [.34, .13],
] as const;
const LIVING = new Color('#516b38');
const NEW = new Color('#758744');
const OLD = new Color('#676d39');
const STEM = new Color('#705542');

/** Neutral, linear pigment modulation. Vascular detail is authored for this leaf outline. */
export function duneVinePigment() {
  const size = 96, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = ((y + .5) / size - .04) / .92;
    const offset = 4 * (y * size + x);
    data.fill(255, offset, offset + 4);
    if (u >= .73) continue; // The runner and petiole sample the neutral atlas column.
    const side = Math.abs((u - .015) / .70 * 1.04 - .52);
    const midrib = Math.exp(-((side / Math.max(.006, .011 - .007 * v)) ** 2)) * (.75 - .4 * v);
    let veins = 0;
    for (const origin of [.16, .30, .44, .59, .72]) {
      const along = v - origin - side * .48 + side * side * .36;
      veins += Math.exp(-((along / .008) ** 2)) * Math.max(0, 1 - 1.4 * side);
    }
    const mottling = Math.sin(x * .18 + Math.sin(y * .12)) * Math.cos(y * .25 - x * .09)
      + Math.sin(x * .83 - y * 1.06) * .32;
    const value = Math.min(1, .89 + .18 * midrib + .047 * veins + .033 * mottling);
    data[offset] = Math.round(255 * Math.min(1, value + .020 * midrib));
    data[offset + 1] = Math.round(255 * value);
    data[offset + 2] = Math.round(255 * Math.min(1, value - .015 * midrib));
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.name = 'Original railroad vine leaf pigment';
  texture.userData.bakeSource = 'procedural:dune-vine-pigment-v1';
  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

type Ground = (x: number, z: number) => number;

function addPetiole(geometry: PlantGeometry, node: Vector3, blade: Vector3, color: Color) {
  const first = geometry.positions.length / 3;
  const middle = node.clone().lerp(blade, .44);
  middle.y += .012;
  geometry.tube([node, middle, blade], [.0025, .0019, .0015], color, 3);
  geometry.bends.fill(0, first, first + 4);
  geometry.bends.fill(.15, first + 4, first + 8);
  geometry.bends.fill(.32, first + 8);
  for (let i = first; i < geometry.positions.length / 3; i++) geometry.uvs[2 * i] = .86;
}

function addBlade(
  geometry: PlantGeometry, base: Vector3, azimuth: number, length: number,
  pitch: number, color: Color, cellCentre: number, ground: Ground,
) {
  const forwardX = Math.cos(azimuth), forwardZ = Math.sin(azimuth);
  const point = (side: number, fraction: number) => {
    const across = side * length;
    const along = fraction * length;
    const x = base.x + forwardX * along - forwardZ * across;
    const z = base.z + forwardZ * along + forwardX * across;
    const arch = Math.sin(Math.PI * fraction) * length * .085;
    const fold = Math.abs(across) * .22 * Math.sin(Math.PI * fraction);
    const y = base.y + pitch * along + arch + fold;
    return new Vector3(x, Math.max(y, ground(x, z + cellCentre) + .018), z);
  };
  const edgeColor = color.clone().multiplyScalar(.84);
  const ribColor = color.clone().lerp(NEW, .22);
  const add = (side: number, fraction: number, pigment: Color) => {
    const index = geometry.vertex(point(side, fraction), pigment, .015 + .70 * (side + .52) / 1.04, .04 + .92 * fraction);
    geometry.bends[index] = .32 + .35 * fraction;
    return index;
  };
  const edge = OUTLINE.map(([side, fraction]) => add(side, fraction, fraction === 0 ? ribColor : edgeColor));
  const firstRib = add(0, .26, ribColor);
  const lastRib = add(0, .64, color);
  const face = (a: number, b: number, c: number) => geometry.indices.push(a, c, b);
  // Keep the broad fold across two interior points so the two lobes take light independently.
  for (let i = 1; i < 7; i++) {
    const rib = i <= 2 ? firstRib : lastRib;
    face(edge[i], edge[i + 1], rib);
  }
  for (let i = 8; i < 14; i++) {
    const rib = i >= 12 ? firstRib : lastRib;
    face(edge[i - 1], edge[i], rib);
  }
  face(edge[0], edge[1], firstRib);
  face(edge[3], lastRib, firstRib);
  face(edge[0], firstRib, edge[13]);
  face(edge[11], firstRib, lastRib);
}

/** Work with the actual triangle elevations. The stock dune still grows between colonies. */
export function buildDuneVines(layout: WorldLayout, ground: Ground) {
  const random = seededRandom(layout.seed + DUNE_VINE_SEED);
  const strips = new Map<number, PlantGeometry>();
  const bladeCentres = new Map<string, Array<{x: number; z: number}>>();
  const roots: PointOnSand[] = [];
  const key = (x: number, z: number) => `${x},${z}`;
  const sand = (x: number, z: number) => {
    const inland = layout.shoreX(z) - x;
    if (inland < 5.56 || inland > 16.6 || !grassCanGrow(layout, x, z) || footpathDistance(x, z) < 1.03) return NaN;
    return ground(x, z);
  };
  const rememberBlade = (x: number, z: number) => {
    const cell = key(Math.floor(x), Math.floor(z));
    let centres = bladeCentres.get(cell);
    if (!centres) bladeCentres.set(cell, centres = []);
    centres.push({x, z});
  };
  for (let lane = 0; lane < 2; lane++) {
    for (let z = -145 + lane * 2.7; z < 143; z += 7.25 + random() * 8.75) {
      const x = layout.shoreX(z) - (lane === 0 ? 6.15 : 9.3) - random() * (lane === 0 ? 2.6 : 4.3);
      if (!Number.isFinite(sand(x, z)) || random() < .22) continue;
      const strip = Math.floor(z / CELL_LENGTH);
      const centre = (strip + .5) * CELL_LENGTH;
      let geometry = strips.get(centre);
      if (!geometry) strips.set(centre, geometry = new PlantGeometry(.18));
      const azimuth = (random() - .5) * Math.PI * .6;
      const branches = 3 + Math.floor(random() * 2);
      for (let branch = 0; branch < branches; branch++) {
        let px = x, pz = z;
        let direction = azimuth + branch * Math.PI * 2 / branches + (random() - .5) * .36;
        const runner: Vector3[] = [];
        const points = 7 + Math.floor(random() * 16);
        for (let i = 0; i < points; i++) {
          const height = sand(px, pz);
          if (!Number.isFinite(height)) break;
          roots.push({x: px, z: pz, y: height});
          const node = new Vector3(px, height + .0018, pz - centre);
          if (runner.length) {
            const previous = runner[runner.length - 1];
            const middle = previous.clone().lerp(node, .5);
            middle.y = ground(middle.x, middle.z + centre) + .002;
            runner.push(middle);
          }
          runner.push(node);
          const side = i % 2 === 0 ? 1 : -1;
          const leafAngle = direction + side * (1.01 + random() * .53);
          const length = .061 + random() * .043;
          const petiole = .041 + random() * .036;
          const base = node.clone().add(new Vector3(Math.cos(leafAngle) * petiole, 0, Math.sin(leafAngle) * petiole));
          base.y = Math.max(height, ground(base.x, base.z + centre)) + .047 + random() * .049;
          const age = random();
          const color = LIVING.clone().lerp(age < .71 ? NEW : OLD, random() * (age < .71 ? .36 : .53));
          addPetiole(geometry, node, base, STEM.clone().lerp(color, .34));
          addBlade(geometry, base, leafAngle, length, (random() - .39) * .31, color, centre, ground);
          rememberBlade(base.x + Math.cos(leafAngle) * length * .5, base.z + centre + Math.sin(leafAngle) * length * .5);
          const step = i < 5 ? .104 + random() * .061 : .166 + random() * .082;
          direction += (random() - .5) * .42;
          const nextX = px + Math.cos(direction) * step, nextZ = pz + Math.sin(direction) * step;
          if (!Number.isFinite(sand((px + nextX) * .5, (pz + nextZ) * .5))) break;
          px = nextX;
          pz = nextZ;
        }
        if (runner.length > 1) {
          const first = geometry.positions.length / 3;
          geometry.tube(runner, runner.map((_, index) => .0032 - .0014 * index / (runner.length - 1)), STEM, 4);
          geometry.bends.fill(0, first);
          for (let i = first; i < geometry.positions.length / 3; i++) geometry.uvs[2 * i] = .86;
        }
      }
    }
  }
  return {
    roots,
    strips: [...strips].map(([centre, plant]) => ({centre, geometry: plant.build()})),
    shadesClump(x: number, z: number) {
      const ix = Math.floor(x), iz = Math.floor(z);
      for (let j = iz - 1; j <= iz + 1; j++) for (let i = ix - 1; i <= ix + 1; i++) {
        const cover = bladeCentres.get(key(i, j));
        if (cover?.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < SHADE_RADIUS * SHADE_RADIUS)) return true;
      }
      return false;
    },
  };
}
