import { CatmullRomCurve3, Vector3 } from 'three';
import { REVIEW_ROUTE } from '../tools/presets';

const eyePath=new CatmullRomCurve3(REVIEW_ROUTE.map(p=>new Vector3(...p.position as [number,number,number])),false,'centripetal');
const bearings:number[]=[],pitches:number[]=[],distances:number[]=[];
const times=REVIEW_ROUTE.map(p=>p.seconds);
const altitudes=REVIEW_ROUTE.map(p=>p.position[1]);
for(const step of REVIEW_ROUTE){
  const [px,py,pz]=step.position,[tx,ty,tz]=step.target;
  const dx=tx-px,dy=ty-py,dz=tz-pz;
  const angle=Math.atan2(dx,dz),previous=bearings.at(-1)??angle;
  bearings.push(previous+Math.atan2(Math.sin(angle-previous),Math.cos(angle-previous)));
  pitches.push(Math.atan2(dy,Math.hypot(dx,dz)));distances.push(Math.hypot(dx,dy,dz));
}
function slope(values:number[],i:number) {
  if(i===0||i===values.length-1)return 0;
  const before=(values[i]-values[i-1])/(times[i]-times[i-1]);
  const after=(values[i+1]-values[i])/(times[i+1]-times[i]);
  return before*after>0 ? 2*before*after/(before+after) : 0;
}
function interpolate(values:number[],i:number,u:number){
  const span=times[i+1]-times[i],u2=u*u,u3=u2*u;
  return (2*u3-3*u2+1)*values[i]+(u3-2*u2+u)*span*slope(values,i)
    +(-2*u3+3*u2)*values[i+1]+(u3-u2)*span*slope(values,i+1);
}

/** Keep the authored sight lines and times while panning at a continuous angular velocity. */
export function reviewCameraPose(seconds:number,eye:Vector3,target:Vector3){
  const time=Math.max(0,Math.min(times[times.length-1],seconds));
  let i=0;while(i<times.length-2&&time>times[i+1])i++;
  const u=(time-times[i])/(times[i+1]-times[i]);
  eyePath.getPoint((i+u)/(times.length-1),eye);
  // The following aerial climb must not pull the harbor pass below the pier deck.
  eye.y=interpolate(altitudes,i,u);
  const yaw=interpolate(bearings,i,u),pitch=interpolate(pitches,i,u);
  const range=distances[i]*(1-u)+distances[i+1]*u,horizontal=range*Math.cos(pitch);
  target.set(Math.sin(yaw)*horizontal,range*Math.sin(pitch),Math.cos(yaw)*horizontal).add(eye);
}
