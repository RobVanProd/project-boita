import { cameraPosition, float, normalWorldGeometry, positionWorld, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Metres in the workshop model. The overlaps remain actual geometry in
 * camera, reflection, silhouette and shadow-caster passes. */
export const clapboardLip={first:.30,pitch:.21,height:.027,depth:.037,centre:.105};
type Aperture={x:number;w:number;lo:number;hi:number};

/** Analytic solar visibility on the exterior front face when the applied CSM
 * receiver bias exceeds an entire lap. Integrate the nearest visible surface
 * over the projected pixel, including sunlight on foreground lip samples. */
export function workshopContactShadow(
  origin:readonly [number,number,number],rotation:number,depth:number,height:number,
  openings:readonly Aperture[],sun:Node,
) {
  const wallNormal=vec3(Math.sin(rotation),0,Math.cos(rotation)), tangent=vec3(Math.cos(rotation),0,-Math.sin(rotation));
  const position=positionWorld.sub(vec3(...origin));
  const frontWallOffset=.08, halfHeight=clapboardLip.height*.5;
  const near=clapboardLip.centre-clapboardLip.depth*.5-frontWallOffset;
  const far=near+clapboardLip.depth;
  const plane=depth*.5+frontWallOffset;
  const facingSun=sun.dot(wallNormal);
  const front=position.dot(wallNormal).sub(plane).abs().lessThan(.0015)
    .and(normalWorldGeometry.dot(wallNormal).greaterThan(.995)).and(facingSun.greaterThan(.001));
  const solarSlope=sun.y.div(facingSun.max(.001)).max(0);
  const start=float(clapboardLip.first-halfHeight).sub(solarSlope.mul(far));
  const width=float(clapboardLip.height).add(solarSlope.mul(clapboardLip.depth)).min(clapboardLip.pitch);
  const phase=position.y.sub(start);
  const footprint=position.y.fwidth().max(.0001);
  const last=(Math.ceil((height-clapboardLip.first)/clapboardLip.pitch)-1)*clapboardLip.pitch;
  const area=(offset:Node,span:Node)=>{
    const integral=(q:Node)=>{
      const t=q.clamp(0,float(last).add(span));
      return t.div(clapboardLip.pitch).floor().mul(span).add(t.mod(clapboardLip.pitch).min(span));
    };
    return integral(offset.add(footprint.mul(.5))).sub(integral(offset.sub(footprint.mul(.5)))).div(footprint);
  };
  const eye=cameraPosition.sub(positionWorld),eyeSlope=eye.y.div(eye.dot(wallNormal).max(.001));
  const e0=eyeSlope.mul(near),e1=eyeSlope.mul(far);
  const viewStart=float(clapboardLip.first-halfHeight).sub(e0.max(e1));
  const viewEnd=float(clapboardLip.first+halfHeight).sub(e0.min(e1));
  const commonStart=start.max(viewStart);
  const commonWidth=start.add(width).min(viewEnd).sub(commonStart).max(0);
  const covered=area(phase,width).sub(area(position.y.sub(commonStart),commonWidth)).clamp();
  const row=phase.div(clapboardLip.pitch).floor().mul(clapboardLip.pitch).add(clapboardLip.first);
  const donor=position.dot(tangent).add(sun.dot(tangent).div(facingSun.max(.001)).mul((near+far)*.5));
  let hasLip=front;
  for(const cut of openings){
    const absent=row.greaterThanEqual(cut.lo-.125).and(row.lessThanEqual(cut.hi+.105))
      .and(donor.sub(cut.x).abs().lessThanEqual(cut.w*.5+.102));
    hasLip=hasLip.and(absent.not());
  }
  return (shadow:Node)=>shadow.min(hasLip.select(covered.oneMinus(),float(1)));
}
