import { Vector3 } from 'three';
import { float, Fn, If, positionWorld, smoothstep, uniform, vec2 } from 'three/tsl';
import type { EnvironmentState } from '../core/types';
import { MICRO_WAVES, waveWindScale, WAVE_COMPONENTS } from './waves';

/** Approximate focusing of daylight by the same refracting surface that the boat rides. */
export function createSeabedLight() {
  const sun=uniform(new Vector3()),clock=uniform(0),waveScale=uniform(1),daylight=uniform(0);
  const focus=Fn(()=>{
    const weight=float(1).toVar(),depth=positionWorld.y.negate();
    If(depth.greaterThan(.04).and(depth.lessThan(8)).and(daylight.greaterThan(.001)),()=>{
      // Trace a ray from the bottom to the mean surface using Snell's law.
      const projected=sun.xz.mul(1/1.333);
      const source=positionWorld.xz.add(projected.mul(depth).div(projected.dot(projected).oneMinus().sqrt()));
      const xx=float(0).toVar(),xz=float(0).toVar(),zz=float(0).toVar();
      for(const w of [WAVE_COMPONENTS[10],WAVE_COMPONENTS[13],MICRO_WAVES[0],MICRO_WAVES[2],MICRO_WAVES[4],MICRO_WAVES[6]]){
        const k=2*Math.PI/w.wavelength, x=Math.cos(w.angle),z=Math.sin(w.angle);
        const phase=source.dot(vec2(x,z)).mul(k).sub(clock.mul(Math.sqrt(9.81*k))).add(w.phase);
        const curvature=phase.sin().mul(-k*k*w.amplitude);
        xx.addAssign(curvature.mul(x*x));xz.addAssign(curvature.mul(x*z));zz.addAssign(curvature.mul(z*z));
      }
      // Compression of a refracted ray bundle increases flux at its footprint. The bound
      // approximates the finite angular extent of the sun and avoids singular sparkle.
      const spread=depth.mul(.25).mul(waveScale);
      const determinant=xx.mul(spread).add(1).mul(zz.mul(spread).add(1)).sub(xz.mul(spread).pow2());
      const irradiance=determinant.abs().max(.54).reciprocal().clamp(.64,1.65);
      const visibility=smoothstep(.03,.65,depth).mul(smoothstep(2.7,8,depth).oneMinus()).mul(daylight);
      weight.addAssign(irradiance.sub(1).mul(visibility));
    });
    return weight;
  })();
  return {focus,update(e:EnvironmentState){
    sun.value.copy(e.sunDirection);clock.value=e.time;waveScale.value=waveWindScale(e.wind);
    const strength=e.weather==='noon' ? .93 : e.weather==='wet' ? .57 : e.weather==='sunset' ? .28 : .035;
    daylight.value=e.weather==='night' ? 0 : strength*Math.max(0,e.sunDirection.y);
  }};
}
