import { footpathDistance } from '../world/footpath';
import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { forecourtFilletEdge } from '../world/pavement';

export const GRASS_CELL_SIZE = 64;
export interface GrassPlacement { x: number; z: number; angle: number; scale: number }
export interface GrassCell { x: number; z: number; placements: GrassPlacement[] }

// These are planted margins, not a uniform density over the entire terrain.
const TARGET_COUNTS = { meadow: 108000, dune: 14000 } as const;

/** Metre-scale habitat field also sampled by the photographic terrain shader. */
export function vergeGrowth(x:number,z:number) {
  return .54 + .26 * Math.sin(x * .31 + Math.sin(z * .073)) * Math.cos(z * .19)
    + .15 * Math.sin(x * .093 - z * .057);
}

/** Fine ground-cover masks. The tree reservation includes the entire verge. */
export function grassCanGrow(layout: WorldLayout, x: number, z: number): boolean {
  const offset = x - layout.roadX(z), az = Math.abs(z);
  const halfPavement = 4.225 + 4.625 * smoothstep(125, 155, az);
  if (az < 155.3 && Math.abs(offset) < halfPavement + .28) return false;
  for (const sign of [-1, 1]) {
    if (Math.hypot(x - layout.roadX(sign * 155), z - sign * 155) < 9.2) return false;
  }
  if (z > -71.3 && z < 107.3 && offset > 4.22 && offset < 6.25) return false;
  // The lot follows the curved road; the opposite verge remains vegetated.
  if (x > -71.4 && x < layout.roadX(z) - 3.9 && z > -54.4 && z < 10.4) return false;
  for (const marginZ of [-.3, 0, .3]) {
    const corner = forecourtFilletEdge(layout, z + marginZ);
    if (corner && x > corner.outerX - .3 && x < corner.innerX + .3) return false;
  }
  if (x > -44.4 && x < layout.roadX(z) - 3.5 && z > -18.4 && z < -5.6) return false;
  if (x > -13 && x < 9 && z > 39 && z < 72) return false;
  if (Math.abs(z - 75) < 3.15 && x > layout.roadX(z) + 3.9 && x < layout.shoreX(z) + 2) return false;
  if (x > 6 && Math.abs(z - 55) < 1.75) return false;
  if (x > layout.shoreX(z) - 5.15) return false;
  return layout.heightAt(x, z) > .25 && footpathDistance(x, z) >= .49;
}

function vergeEdge(z: number, side: number) {
  const halfPavement = 4.225 + 4.625 * smoothstep(125, 155, Math.abs(z));
  return Math.max(halfPavement + .55, side > 0 && z > -71 && z < 108 ? 6.33 + .07 * Math.sin(z * .93) + .04 * Math.sin(z * 2.17) : 5.55);
}

export function scatterGrass(layout: WorldLayout, layer: 'meadow' | 'dune'): GrassPlacement[] {
  const random = seededRandom(layout.seed + (layer === 'meadow' ? 1931 : 1932));
  const placements: GrassPlacement[] = [];
  const target = TARGET_COUNTS[layer];
  for (let attempt = 0; attempt < target * 7 && placements.length < target; attempt++) {
    let x: number, z: number;
    const zone = random();
    if (layer === 'dune') {
      z = -180 + random() * 360;
      const duneWidth = 9.5 + 3.2 * Math.sin(z * .074) + 2.5 * Math.sin(z * .131);
      x = layout.shoreX(z) - 5.2 - random() * duneWidth;
    } else if (zone < .69) {
      // Dense narrow verge plus a softer falloff into unmown meadow.
      z = -154 + random() * 308;
      const side = random() > .5 ? 1 : -1;
      const width = 10 + 3.4 * Math.sin(z * .069 + side) + 2.5 * Math.sin(z * .157);
      const margin = random() ** 2.58 * width;
      x = layout.roadX(z) + side * (vergeEdge(z, side) + margin);
    } else if (zone < .88) {
      const edge = random();
      if (edge < .54) { x = -71.6 - random() * 3; z = -55 + random() * 66; }
      else {
        z = edge < .77 ? -54.6 - random() * 2.9 : 10.6 + random() * 2.9;
        x = -73 + random() * (layout.roadX(z) + 68);
      }
    } else if (zone < .94) {
      z = -175 + random() * 350;
      x = layout.shoreX(z) - 7 - random() * 14;
    } else {
      z = -190 + random() * 380;
      x = -145 + random() * 155;
    }
    if (!grassCanGrow(layout, x, z)) continue;
    // Moisture/soil patches are several metres wide, independent of cell edges.
    const patch = vergeGrowth(x,z);
    if (random() > patch + (layer === 'dune' ? -.06 : .12)) continue;
    const slopeX = (layout.heightAt(x + .2, z) - layout.heightAt(x - .2, z)) / .4;
    const slopeZ = (layout.heightAt(x, z + .2) - layout.heightAt(x, z - .2)) / .4;
    if (Math.hypot(slopeX, slopeZ) > .58) continue;
    // Short grass across the walked margin grades into taller seed patches.
    const roadMargin = Math.abs(x - layout.roadX(z)) - vergeEdge(z, Math.sign(x - layout.roadX(z)));
    const growth = layer === 'dune' ? .7 + patch * .58
      : .24 + smoothstep(.12, 3.1, roadMargin) * .57 + patch * .32;
    placements.push({ x, z, angle: random() * Math.PI * 2, scale: growth * (.77 + random() * .42) * (.42 + .58 * smoothstep(.49, 1, footpathDistance(x, z))) });
  }
  return placements;
}

/** Separate draw bounds let the renderer discard unseen grass cells. */
export function partitionGrassCells(placements: GrassPlacement[]): GrassCell[] {
  const cells = new Map<string, GrassCell>();
  for (const placement of placements) {
    const x = Math.floor(placement.x / GRASS_CELL_SIZE), z = Math.floor(placement.z / GRASS_CELL_SIZE);
    const key = `${x},${z}`;
    if (!cells.has(key)) cells.set(key, {x, z, placements: []});
    cells.get(key)!.placements.push(placement);
  }
  return [...cells.values()].sort((a, b) => a.z - b.z || a.x - b.x);
}
