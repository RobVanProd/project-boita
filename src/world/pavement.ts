import type { WorldLayout } from '../core/types';

export const ROAD_SURFACE_Y = 2.676;
export const FORECOURT_MIN_Z = -54;
export const FORECOURT_MAX_Z = 10;
export const FORECOURT_CORNER_RADIUS = 4;

/** Grounded quarter-circle junction corners, shared by pavement and groundcover exclusion. */
export function forecourtFilletEdge(layout: WorldLayout, z: number): { outerX: number; innerX: number; u: number; direction: number } | null {
  let u: number, direction: number;
  if (z >= FORECOURT_MAX_Z && z <= FORECOURT_MAX_Z + FORECOURT_CORNER_RADIUS) {
    direction = 1; u = (z - FORECOURT_MAX_Z) / FORECOURT_CORNER_RADIUS;
  } else if (z <= FORECOURT_MIN_Z && z >= FORECOURT_MIN_Z - FORECOURT_CORNER_RADIUS) {
    direction = -1; u = (FORECOURT_MIN_Z - z) / FORECOURT_CORNER_RADIUS;
  } else return null;
  return {
    outerX: layout.roadX(z) - 4.19 - FORECOURT_CORNER_RADIUS * (1 - Math.sqrt(Math.max(0, 2 * u - u * u))),
    innerX: layout.roadX(z) - 4.10,
    u, direction,
  };
}
