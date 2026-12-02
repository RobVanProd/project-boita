import { clamp } from '../core/random';
import { roadX, shoreX } from './layout';

// A foot-worn shortcut from the roadside walk to the south end of the timber boardwalk.
export const PATH_START_Z=-49, PATH_END_Z=34;
export const PATH_START_X=roadX(PATH_START_Z)+6.22, PATH_END_X=shoreX(PATH_END_Z)-3.4;
export function footpathX(z:number) {
  const u=clamp((z-PATH_START_Z)/(PATH_END_Z-PATH_START_Z),0,1);
  const angle=u*Math.PI*2;
  return PATH_START_X+(PATH_END_X-PATH_START_X)*u+2.40*Math.sin(angle)-1.45*Math.sin(2*angle);
}
export function footpathDistance(x:number,z:number) {
  return Math.hypot(x-footpathX(z), z-clamp(z,PATH_START_Z,PATH_END_Z));
}
