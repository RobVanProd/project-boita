import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat } from 'three';
import type { Node } from 'three/webgpu';
import { abs, float, Fn, If, mx_noise_float, positionWorld, smoothstep, texture, vec2 } from 'three/tsl';
import type { WorldLayout } from '../core/types';
import { clamp } from '../core/random';
import { sampleWaveHeight } from './waves';

export const SHORE_WASH_REACH = 285;
export const SHORE_WASH_SEGMENTS = 350;

/** A cross-shore foam band follows the same beach contact and incoming wave as the water. */
export function createShoreWash(layout: WorldLayout, contactAt: (z: number) => number) {
  const count = SHORE_WASH_SEGMENTS + 1;
  const xOrigin = layout.shoreX(0);
  const sections = Array.from({ length: count }, (_, i) => {
    const z = -SHORE_WASH_REACH + i / SHORE_WASH_SEGMENTS * (2 * SHORE_WASH_REACH);
    return { z, contact: contactAt(z), incoming: layout.shoreX(z) + 9 };
  });
  const values = new Uint16Array(count * 2);
  const map = new DataTexture(values, count, 1, RGFormat, HalfFloatType);
  map.name = 'Coastal breaker position and strength';
  map.minFilter = map.magFilter = LinearFilter;

  function update(time: number, wind: number) {
    for (const [i, {z, contact, incoming}] of sections.entries()) {
      const height = sampleWaveHeight(incoming, z, time - .8, wind);
      const pulse = clamp(.43 + height * 5.3, 0, 1);
      values[2 * i] = DataUtils.toHalfFloat(contact + 2.5 - pulse * 1.6 - xOrigin);
      values[2 * i + 1] = DataUtils.toHalfFloat(pulse);
    }
    map.needsUpdate = true;
  }

  function coverage(shoreDistance: Node, sheet: Node, wind: Node) {
    return Fn(() => {
      const result = float(0).toVar();
      const z = positionWorld.z;
      const reach = smoothstep(SHORE_WASH_REACH - 5, SHORE_WASH_REACH, abs(z)).oneMinus();

      // Keep the high-frequency breakup on the shallow coastal strip. The
      // explicit base level also makes this lookup safe under fragment flow.
      If(reach.greaterThan(0).and(abs(shoreDistance).lessThan(11)), () => {
        const u = z.add(SHORE_WASH_REACH).mul(SHORE_WASH_SEGMENTS / (2 * SHORE_WASH_REACH))
          .add(.5).div(count);
        const state = texture(map, vec2(u, .5)).level(float(0)).rg;
        const crossShore = abs(positionWorld.x.sub(state.r.add(xOrigin)));
        const radius = state.g.mul(.59).add(.18);
        const edge = smoothstep(.15, 1, crossShore.div(radius)).oneMinus();
        If(edge.greaterThan(0), () => {
          const eddy = mx_noise_float(sheet.mul(.91));
          const bubbles = mx_noise_float(sheet.mul(5.7).add(eddy.mul(1.9)));
          const strands = smoothstep(.02, .36, bubbles.add(eddy.mul(.68)).abs());
          const islands = smoothstep(-.37, .25, eddy.add(bubbles.mul(.42)));
          const strength = state.g.mul(wind.min(1.4).mul(.43).add(.39));
          result.assign(reach.mul(edge).mul(strength).mul(strands).mul(islands).mul(.67));
        });
      });

      return result;
    })();
  }

  return { map, update, coverage };
}
