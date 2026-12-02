import { Group, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { batchStatic } from './geometry';
import { smoothstep } from '../core/random';
import { fabricMesh, garmentSurface, sleeveGeometry } from './work-shirt';

const up=new Vector3(0,1,0);
function skinLimb(raw:Group,from:Vector3,to:Vector3,radii:number[],depth:number,material:MeshStandardMaterial) {
  const axis=to.clone().sub(from).normalize();
  const across=new Vector3(1,0,0).addScaledVector(axis,-axis.x).normalize();
  const front=across.clone().cross(axis).normalize();
  const segments=Math.max(...radii)<.016?10:22;
  return fabricMesh(raw,garmentSurface((radii.length-1)*2,segments,(v,a)=>{
    const row=v*(radii.length-1),i=Math.min(radii.length-2,Math.floor(row)),f=row-i;
    const r=radii[i]*(1-f)+radii[i+1]*f;
    return from.clone().lerp(to,v).addScaledVector(across,r*Math.sin(a)).addScaledVector(front,r*depth*Math.cos(a));
  }),material);
}
function oval(parent:Group,p:Vector3,size:[number,number,number],material:MeshStandardMaterial){
  const o=new Mesh(new SphereGeometry(1,16,12),material);o.position.copy(p);o.scale.set(...size);
  o.castShadow=o.receiveShadow=true;parent.add(o);return o;
}
function rimVertices(pivot:Group) {
  pivot.updateWorldMatrix(true,true);
  const points:Vector3[]=[],inverse=pivot.matrixWorld.clone().invert();
  pivot.traverse(mesh=>{
    if(!(mesh instanceof Mesh)||!/InteriorSteeringWheel0[12]/.test(mesh.name))return;
    const matrix=inverse.clone().multiply(mesh.matrixWorld);
    const position=mesh.geometry.getAttribute('position');
    for(let i=0;i<position.count;i++)points.push(new Vector3().fromBufferAttribute(position,i).applyMatrix4(matrix));
  });
  if(!points.length)throw new Error('The steering grip requires the imported wheel rim.');
  return points;
}
function closest(points:Vector3[],guess:Vector3){
  let best=points[0],distance=Infinity;
  for(const point of points){const d=point.distanceToSquared(guess);if(d<distance){best=point;distance=d;}}
  return best.clone();
}
const steeringAxis=new Vector3(0,0,1);
// On a tight corner one hand feeds the rim while its partner continues the turn. The
// irregular, flattened rim is sampled in wheel coordinates so the moving palm stays on it.
function gripTrack(points:Vector3[],neutral:Vector3){
  const step=.035,extent=70;
  const samples=Array.from({length:2*extent+1},(_,i)=>closest(points,neutral.clone().applyAxisAngle(steeringAxis,(i-extent)*step)));
  return (offset:number,out:Vector3)=>{
    const sample=Math.max(0,Math.min(2*extent-.00001,offset/step+extent));
    const i=Math.floor(sample);return out.lerpVectors(samples[i],samples[i+1],sample-i);
  };
}
function skinHand(parent:Group,anchor:Vector3,side:number,skin:MeshStandardMaterial) {
  const raw=new Group();const local=(x:number,y:number,z:number)=>new Vector3(x*side,y,z);
  oval(raw,local(.006,-.009,-.010),[.031,.039,.018],skin).rotation.z=side*.30;
  const knuckle=skin.clone();knuckle.name='driver-hand-knuckles';knuckle.color.multiplyScalar(.94);
  for(let i=0;i<4;i++){
    const level=.020-i*.013;
    const root=local(.015,level,-.018),mid=local(.025,level+.006,.008),tip=local(-.010-i*.001,level+.005,.015);
    skinLimb(raw,root,mid,[.0065,.0082,.0075],.9,skin);
    skinLimb(raw,mid,tip,[.0075,.0069,.0043],.9,skin);
    oval(raw,mid,[.0079,.0074,.0077],knuckle);
  }
  const thumbBase=local(-.008,.009,-.020),thumbKnuckle=local(-.026,.027,-.007),thumbTip=local(-.024,.025,.016);
  skinLimb(raw,thumbBase,thumbKnuckle,[.011,.010,.009],.90,skin);
  skinLimb(raw,thumbKnuckle,thumbTip,[.009,.008,.0055],.88,skin);
  const hand=batchStatic(raw);hand.name='driver-grip-'+(side>0?'high':'low');
  hand.position.copy(anchor);parent.add(hand);return hand;
}
function joint(parent:Group,raw:Group,origin:Vector3,restEnd:Vector3,name:string) {
  const vector=restEnd.clone().sub(origin),length=vector.length(),rest=vector.clone().normalize();
  const basis=new Quaternion().setFromUnitVectors(up,rest),inverse=basis.clone().invert();
  const seg=batchStatic(raw);seg.name=name;
  seg.traverse(o=>{if(o instanceof Mesh)o.geometry.translate(-origin.x,-origin.y,-origin.z).applyQuaternion(inverse);});
  parent.add(seg);const delta=new Quaternion(),direction=new Vector3();
  return (start:Vector3,end:Vector3)=>{
    direction.subVectors(end,start);seg.scale.y=direction.length()/length;direction.normalize();
    seg.position.copy(start);seg.quaternion.copy(delta.setFromUnitVectors(rest,direction)).multiply(basis);
  };
}
/** Grip positions are fixed in the physical rim's coordinate system. The elbow
 * solves a two-segment triangle with its bend directed out and down. */
export function fitDriverArms(parent:Group,pivot:Group,shirt:MeshStandardMaterial,skin:MeshStandardMaterial){
  const rest=pivot.quaternion.clone(),inverse=rest.clone().invert(),rotation=new Quaternion(),points=rimVertices(pivot);
  const arms=[-1,1].map(side=>{
    const high=side>0,shoulder=new Vector3(side*.174+(high?.005:0),high?.858:.844,high?.436:.416);
    const elbowRest=new Vector3(side*(high?.236:.239),high?.704:.662,high?.667:.654);
    const guess=new Vector3(high?.112:-.161,high?.842:.759,high?.989:.956);
    const wheelLocal=closest(points,guess.clone().sub(pivot.position).applyQuaternion(inverse));
    const anchor=wheelLocal.clone().applyQuaternion(rest).add(pivot.position);
    const track=gripTrack(points,wheelLocal),delta=new Quaternion(),feedRotation=new Quaternion();
    const wristOffset=new Vector3(side*.012,-.013,-.038);
    const wristRest=anchor.clone().add(wristOffset),humerus=shoulder.distanceTo(elbowRest),radius=elbowRest.distanceTo(wristRest);
    const upper=new Group(),lower=new Group();
    const sleeve=fabricMesh(upper,sleeveGeometry(shoulder,elbowRest,side),shirt);sleeve.position.copy(shoulder);
    skinLimb(upper,shoulder.clone().lerp(elbowRest,.57),elbowRest,[.036,.042,.043,.038,.033],.93,skin);
    oval(lower,elbowRest,[.034,.031,.033],skin);
    skinLimb(lower,elbowRest,wristRest,[.031,.037,.043,.040,.034,.028,.024],.88,skin);
    const upperPose=joint(parent,upper,shoulder,elbowRest,'driver-upper-arm'),forePose=joint(parent,lower,elbowRest,wristRest,'driver-forearm');
    const hand=skinHand(parent,anchor,side,skin),wrist=new Vector3(),elbow=new Vector3(),axis=new Vector3(),bend=new Vector3(),shoulderNow=new Vector3();
    return (t:number,angle:number)=>{
      const turn=Math.abs(angle),direction=Math.sign(angle),leading=direction*side>0;
      const first=leading?smoothstep(.52,1.35,turn):smoothstep(1.18,1.95,turn);
      const second=leading?smoothstep(1.77,2.38,turn):smoothstep(2.19,2.78,turn);
      const feed=-direction*(1.12*first+.87*second);
      track(feed,hand.position).applyQuaternion(pivot.quaternion).add(pivot.position);
      delta.copy(pivot.quaternion).multiply(feedRotation.setFromAxisAngle(steeringAxis,feed)).multiply(inverse);
      hand.quaternion.copy(delta);
      wrist.copy(wristOffset).applyQuaternion(delta).add(hand.position);
      shoulderNow.copy(shoulder);shoulderNow.y+=.0017*Math.sin(t*1.62+(high?.3:0));
      axis.subVectors(wrist,shoulderNow);const d=axis.length();axis.divideScalar(d);
      const along=Math.min(humerus,Math.max(0,(humerus*humerus-radius*radius+d*d)/(2*d)));
      bend.subVectors(elbowRest,shoulder);bend.addScaledVector(axis,-bend.dot(axis)).normalize();
      elbow.copy(shoulderNow).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,humerus*humerus-along*along)));
      upperPose(shoulderNow,elbow);forePose(elbow,wrist);
    };
  });
  const update=(t:number)=>{
    rotation.copy(inverse).multiply(pivot.quaternion);
    const angle=2*Math.atan2(rotation.z,rotation.w);
    for(const pose of arms)pose(t,angle);
  };
  update(0);return update;
}
