import { CatmullRomCurve3, Vector3 } from 'three';
import type { WorldLayout } from '../core/types';
import { smoothstep } from '../core/random';

export const TURN_RADIUS = 7;
export const TURN_CENTER_Z = 155;
export function laneOffset(z: number): number { return 1.72 + (TURN_RADIUS - 1.72) * smoothstep(125, 155, Math.abs(z)); }
const roadContactHeight = (z: number) => 2.6765 + .002 * smoothstep(145, 155, Math.abs(z));

/** One closed geometric route, with real paved turnarounds and lower speed on the bends. */
export function createTrafficRoute(layout: WorldLayout) {
  const points: Vector3[] = [];
  for (let i=0;i<=100;i++){const z=155-310*i/100;points.push(new Vector3(layout.roadX(z)-laneOffset(z),roadContactHeight(z),z));}
  for (let i=1;i<=32;i++){const a=Math.PI+i/32*Math.PI;points.push(new Vector3(layout.roadX(-155)+TURN_RADIUS*Math.cos(a),2.6785,-155+TURN_RADIUS*Math.sin(a)));}
  for (let i=1;i<=100;i++){const z=-155+310*i/100;points.push(new Vector3(layout.roadX(z)+laneOffset(z),roadContactHeight(z),z));}
  for (let i=1;i<32;i++){const a=i/32*Math.PI;points.push(new Vector3(layout.roadX(155)+TURN_RADIUS*Math.cos(a),2.6785,155+TURN_RADIUS*Math.sin(a)));}
  const curve=new CatmullRomCurve3(points,true,'centripetal');curve.arcLengthDivisions=4096;curve.updateArcLengths();
  const length=curve.getLength(), count=2048, distances=new Float64Array(count+1), travel=new Float64Array(count+1);
  let previous=curve.getPointAt(0);
  for(let i=1;i<=count;i++){
    const point=curve.getPointAt(i/count),ds=point.distanceTo(previous);
    const speedFactor=1-.62*smoothstep(125,148,Math.abs(point.z));
    distances[i]=distances[i-1]+ds;travel[i]=travel[i-1]+ds/speedFactor;previous=point;
  }
  const circuitTravel=travel[count];
  function phaseAt(startZ:number,direction:number):number{
    let nearest=Infinity,best=0;
    for(let i=0;i<count;i++){
      const p=curve.getPointAt(i/count),t=curve.getTangentAt(i/count);
      if(Math.sign(t.z)!==direction)continue;
      const distance=Math.abs(p.z-startZ);if(distance<nearest){nearest=distance;best=travel[i];}
    }return best;
  }
  function sample(time:number,speed:number,phase=0){
    const elapsed=time*speed+phase,lap=Math.floor(elapsed/circuitTravel),wrapped=((elapsed%circuitTravel)+circuitTravel)%circuitTravel;
    let lo=0,hi=count;while(lo+1<hi){const mid=(lo+hi)>>>1;if(travel[mid]<=wrapped)lo=mid;else hi=mid;}
    const f=(wrapped-travel[lo])/(travel[hi]-travel[lo]);
    const u=(lo+f)/count,position=curve.getPointAt(u),tangent=curve.getTangentAt(u);
    const heading=Math.atan2(tangent.x,tangent.z);
    const ta=curve.getTangentAt(((u-.0008)%1+1)%1),tb=curve.getTangentAt((u+.0008)%1);
    const da=Math.atan2(tb.x,tb.z)-Math.atan2(ta.x,ta.z);
    const signedAngle=Math.atan2(Math.sin(da),Math.cos(da));
    const curvature=signedAngle/(length*.0016);
    const distance=lap*length+distances[lo]+(distances[hi]-distances[lo])*f;
    return{position,heading,distance,curvature,speed:speed*(1-.62*smoothstep(125,148,Math.abs(position.z)))};
  }
  return{curve,length,circuitTravel,phaseAt,sample};
}
