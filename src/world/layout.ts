import { harborKeyDepth } from './harbor-key';
import type { WorldLayout } from '../core/types';
import { smoothstep } from '../core/random';
export const WORLD_SEED = 20261201;
// The mature verge oak supplies the deposited leaves alongside the east walk.
export const VERGE_OAK = {z: -26.2, setback: 10.55} as const;
export const roadX = (z: number) => -34 + 9 * Math.sin(z / 108);
export const shoreX = (z: number) => 15 + 10 * Math.sin(z / 101) + 2.4 * Math.sin(z / 29);
// One continuous submerged sandbank, also sampled by water absorption/refraction.
export const SANDBANK = { x: 110, z: 120, sigmaX: 34, sigmaZ: 47, depth: 2.3 } as const;
export function seabedDepth(x: number, z: number): number {
  const offshore = x - shoreX(z);
  const base = Math.min(14, offshore * 0.17 + 0.15);
  const radius = ((x - SANDBANK.x) / SANDBANK.sigmaX) ** 2 + ((z - SANDBANK.z) / SANDBANK.sigmaZ) ** 2;
  const weight = Math.exp(-radius) * smoothstep(5, 28, offshore);
  return Math.min(base * (1 - weight) + SANDBANK.depth * weight, harborKeyDepth(x,z));
}
export function heightAt(x: number, z: number): number {
  const inland = shoreX(z) - x;
  if (inland < 0) return -seabedDepth(x, z);
  const coast = 2.65 * smoothstep(0, 22, inland);
  const slope = smoothstep(63, 170, inland) * (8 + 4 * Math.sin(z / 65) + 2 * Math.sin(x / 26));
  const ripple = Math.sin(x * 0.16 + z * 0.04) * Math.sin(z * 0.13) * 0.22;
  const offset = x - roadX(z);
  const shoulder = Math.abs(offset);
  let y = (coast + slope + ripple) * smoothstep(8.5, 17, shoulder) + 2.65 * (1 - smoothstep(8.5, 17, shoulder));
  // Behind the poured walk the sandy loam is banked against the slab.
  // Keep the dropped driveway and the shallow footpath apron at their original grade.
  if (z > -71 && z < 106 && offset > 4.8 && offset < 10.8) {
    const walk = smoothstep(-71, -67.8, z) * (1 - smoothstep(102.6, 106, z));
    const crossings = smoothstep(2.8, 4.8, Math.abs(z - 75)) * smoothstep(.8, 2.6, Math.abs(z + 49));
    const bank = smoothstep(4.8, 5.8, offset) * (1 - smoothstep(7, 10.8, offset));
    y += (.118 + .014 * Math.sin(z * .87) + .011 * Math.sin(z * .27)) * walk * crossings * bank;
  }
  const lot = smoothstep(-76, -71, x) * (1 - smoothstep(roadX(z) - 5, roadX(z), x)) * smoothstep(-60, -55, z) * (1 - smoothstep(12, 17, z));
  y = y * (1 - lot) + 2.65 * lot;
  const marina = smoothstep(-17, -12, x) * (1 - smoothstep(7, 12, x)) * smoothstep(34, 39, z) * (1 - smoothstep(74, 79, z));
  const townGrade = y * (1 - marina) + 2.25 * marina;
  // The inland catchment rises behind the town. Broad dune ridges connect the
  // far ends of the drivable slice to the headlands without lifting the coast.
  const inlandRidge = smoothstep(184, 443, inland) * (31 + 12*Math.sin(z/142) + 8*Math.cos((x+z*.48)/93));
  const beyondRoad = smoothstep(173, 404, Math.abs(z));
  const duneRidge = beyondRoad * smoothstep(7, 62, inland) * (10 + 6*Math.sin(z/91+x/85) + 4*Math.cos(x/38-z/97));
  return townGrade + inlandRidge + duneRidge;
}
export function isReserved(x: number, z: number): boolean {
  if (Math.abs(x - roadX(z)) < 10.5) return true;
  if (x > shoreX(z) - 8) return true;
  // Curated lot and marina service buildings. Keep groundcover out of their footprints.
  if (x > -71 && x < -11 && z > -55 && z < 12) return true;
  if (x > -18 && x < 15 && z > 25 && z < 88) return true;
  return false;
}
export const layout: WorldLayout = { seed: WORLD_SEED, roadHalfWidth: 3.45, roadLength: 330, roadX, shoreX, heightAt, isReserved };
