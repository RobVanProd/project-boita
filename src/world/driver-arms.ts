import grip from './driver-grip.json';
import overhand from './driver-grip-overhand.json';
import { steeringRimProfile,fitRimPads } from './driver-rim';
import { Bone, BufferGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, Uint16BufferAttribute, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { batchStatic } from './geometry';
import { smoothstep } from '../core/random';
import { driverArmTexture } from '../materials/textures';
import { fabricMesh, sleeveGeometry } from './work-shirt';

const up=new Vector3(0,1,0);
function rimSurface(pivot:Group) {
  pivot.updateWorldMatrix(true,true);
  const points:Vector3[]=[],edges:[Vector3,Vector3][]=[];
  const inverse=pivot.matrixWorld.clone().invert();
  pivot.traverse(mesh=>{
    if(!(mesh instanceof Mesh)||!/InteriorSteeringWheel0[12]/.test(mesh.name))return;
    const matrix=inverse.clone().multiply(mesh.matrixWorld);
    const attr=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index;
    const part=Array.from({length:attr.count},(_,i)=>new Vector3().fromBufferAttribute(attr,i).applyMatrix4(matrix));
    points.push(...part);
    for(let i=0;i<(idx?.count??attr.count);i+=3)for(let j=0;j<3;j++){
      const a=i+j,b=i+(j+1)%3;edges.push([part[idx?idx.getX(a):a],part[idx?idx.getX(b):b]]);
    }
  });
  if(!points.length)throw new Error('The steering grip requires the imported wheel rim.');
  return {points,edges};
}
function closest(points:Vector3[],guess:Vector3){
  let best=points[0],distance=Infinity;
  for(const point of points){const d=point.distanceToSquared(guess);if(d<distance){best=point;distance=d;}}
  return best.clone();
}
const steeringAxis=new Vector3(0,0,1);
// On a tight corner one hand feeds the rim while its partner continues the turn. The
// irregular, flattened rim is sampled in wheel coordinates so the moving palm stays on it.
function gripTrack(profile:ReturnType<typeof steeringRimProfile>,contact:Vector3) {
  const step=.035,extent=70;
  const phi=Math.atan2(contact.y,contact.x);
  const samples=Array.from({length:2*extent+3},(_,i)=>profile.centreAt(phi+(i-extent-1)*step));
  const tangents=samples.slice(1,-1).map((_,i)=>Math.atan2(samples[i+2].y-samples[i].y,samples[i+2].x-samples[i].x));
  const centre=samples[extent+1].clone(),offset=contact.clone().sub(centre),temp=new Vector3();
  const delta=tangents.map(a=>Math.atan2(Math.sin(a-tangents[extent]),Math.cos(a-tangents[extent])));
  // Unwrap the tangent across a corner of the non-circular rim.
  for(let i=1;i<delta.length;i++)
    delta[i]=delta[i-1]+Math.atan2(Math.sin(delta[i]-delta[i-1]),Math.cos(delta[i]-delta[i-1]));
  const zero=delta[extent];
  const neutralTangent=tangents[extent];
  return {centre,neutralTangent, sample(feed:number,out:Vector3) {
    const u=Math.max(0,Math.min(2*extent-.00001,extent+feed/step)),i=Math.floor(u),f=u-i;
    const turn=delta[i]+f*(delta[i+1]-delta[i])-zero;
    out.lerpVectors(samples[i+1],samples[i+2],f).add(temp.copy(offset).applyAxisAngle(steeringAxis,turn));
    return turn;
  }};
}

/** Bind-pose skin shared by the car and launch. All points are in the seated operator's frame. */
export function anatomicalArm(shoulder:Vector3,elbow:Vector3,wrist:Vector3,centre:Vector3,orientation:Quaternion,side:number,handPose:Pick<typeof grip,'positions'>=grip) {
  const axis = wrist.clone().sub(elbow), normal = axis.clone().normalize();
  const across = (handPose===grip?new Vector3(.06,1,.19):new Vector3(-.32*side,.95,-.06)).applyQuaternion(orientation);
  across.addScaledVector(normal,-normal.dot(across)).normalize();
  const depth = normal.clone().cross(across).multiplyScalar(side);
  const humerus = elbow.clone().sub(shoulder);
  const upperAxis = humerus.clone().normalize();
  const upperAcross = across.clone().applyQuaternion(new Quaternion().setFromUnitVectors(normal,upperAxis));
  const upperDepth = upperAxis.clone().cross(upperAcross).multiplyScalar(side);
  const positions:number[]=[], indices=grip.indices.slice(), joints:number[]=[], weights:number[]=[];
  const palm = new Vector3(), arm = new Vector3(), bicep = new Vector3();
  const unit = grip.unitMetres;
  for (let i=0; i<grip.blend.length; i++) {
    const k=i*3, handWeight=grip.blend[i]/255, lowerWeight=Math.min(1-handWeight,grip.lower[i]/255);
    const upperWeight=1-handWeight-lowerWeight;
    palm.fromArray(handPose.positions,k).multiplyScalar(unit);
    palm.x*=side;
    palm.applyQuaternion(orientation).add(centre);
    arm.copy(elbow).addScaledVector(axis,grip.forearm[k]*unit)
      .addScaledVector(across,grip.forearm[k+1]*unit).addScaledVector(depth,grip.forearm[k+2]*unit);
    bicep.copy(shoulder).addScaledVector(humerus,grip.upper[k]*unit)
      .addScaledVector(upperAcross,grip.upper[k+1]*unit).addScaledVector(upperDepth,grip.upper[k+2]*unit);
    bicep.multiplyScalar(upperWeight).addScaledVector(arm,lowerWeight).addScaledVector(palm,handWeight);
    positions.push(...bicep.toArray());
    joints.push(0,1,2,0);
    weights.push(upperWeight,lowerWeight,handWeight,0);
  }
  if(side<0)for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
  const g = new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new Float32BufferAttribute(grip.uv.map(v=>v/65535),2));
  g.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4));
  g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  g.setIndex(indices);
  // OBJ has separate UV islands at each nail and at the wrist. Accumulate
  // area-weighted normals on the source topology before duplicating UV seams.
  function smoothNormals(vertices:number[]) {
    const normals=Array.from({length:Math.max(...grip.normalGroup)+1},()=>new Vector3());
    const a=new Vector3(),b=new Vector3(),c=new Vector3();
    for(let f=0;f<indices.length;f+=3) {
      const i=indices[f],j=indices[f+1],k=indices[f+2];
      a.fromArray(vertices,i*3);b.fromArray(vertices,j*3);c.fromArray(vertices,k*3);
      b.sub(a).cross(c.sub(a));
      normals[grip.normalGroup[i]].add(b);normals[grip.normalGroup[j]].add(b);normals[grip.normalGroup[k]].add(b);
    }
    normals.forEach(n=>n.normalize());
    return grip.normalGroup.flatMap(id=>normals[id].toArray());
  }
  const baseNormals=smoothNormals(positions);
  g.setAttribute('normal',new Float32BufferAttribute(baseNormals,3));
  return {geometry:g,positions,indices};
}

function armSkin(parent:Group, upper:Bone, forearm:Bone, hand:Bone, shoulder:Vector3,
  elbow:Vector3, wrist:Vector3, centre:Vector3, orientation:Quaternion, side:number, skin:MeshStandardMaterial, pivot:Group, rest:Quaternion, wheelContact:Vector3, profile:ReturnType<typeof steeringRimProfile>,releaseMaterial:()=>void) {
  const {geometry:g,positions,indices}=anatomicalArm(shoulder,elbow,wrist,centre,orientation,side,overhand);
  const mesh=new SkinnedMesh(g,skin);
  mesh.name='Driver forearm and hand';mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
  parent.add(mesh);parent.updateWorldMatrix(true,true);
  const skeleton=new Skeleton([upper,forearm,hand]);mesh.bind(skeleton);skeleton.update();
  // r181 initializes the first skeleton when compiling the shared velocity node.
  // The second arm uses the same pipeline and needs its own initial pose too.
  Object.assign(skeleton,{previousBoneMatrices:skeleton.boneMatrices.slice()});
  function disposeArm() {
    g.removeEventListener('dispose',disposeArm);
    skeleton.dispose();releaseMaterial();
  }
  g.addEventListener('dispose',disposeArm);
  return fitRimPads(g,positions,pivot.position,rest,wheelContact,profile,indices);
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
  const rest=pivot.quaternion.clone(),inverse=rest.clone().invert(),rotation=new Quaternion(),rim=rimSurface(pivot),points=rim.points,profile=steeringRimProfile(rim.edges);
  const armSkinMaterial=skin.clone();
  armSkinMaterial.name='driver-anatomical-skin';
  if(typeof document!=='undefined' && typeof document.createElementNS==='function'){
    armSkinMaterial.map=driverArmTexture();
    armSkinMaterial.color.setRGB(1,1,1);
  }
  let liveArms=2;
  const releaseMaterial=()=>{if(--liveArms===0)armSkinMaterial.dispose();};
  const arms=[-1,1].map(side=>{
    const high=side>0,shoulder=new Vector3(side*.174+(high?.005:0),high?.858:.844,high?.436:.416);
    const elbowRest=new Vector3(side*(high?.158:.163),high?.704:.689,high?.667:.654);
    const guess=new Vector3(high?.108:-.112,high?.842:.833,high?.989:.981);
    const wheelLocal=closest(points,guess.clone().sub(pivot.position).applyQuaternion(inverse));
    const anchor=wheelLocal.clone().applyQuaternion(rest).add(pivot.position);
    const track=gripTrack(profile,wheelLocal),delta=new Quaternion(),feedRotation=new Quaternion();
    const centre=track.centre.clone().applyQuaternion(rest).add(pivot.position);
    const angle=track.neutralTangent-Math.PI/2+(side<0?Math.PI:0);
    // The donor grip uses -Z towards the driver. The imported wheel faces
    // the driver with +Z. Turn the contact frame about its radial X axis.
    const orientation=rest.clone().multiply(new Quaternion().setFromAxisAngle(steeringAxis,angle))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.PI));
    const wristOffset=new Vector3(overhand.wrist[0]*side,overhand.wrist[1],overhand.wrist[2])
      .applyQuaternion(orientation).add(centre).sub(anchor);
    const wristRest=anchor.clone().add(wristOffset),humerus=shoulder.distanceTo(elbowRest),radius=elbowRest.distanceTo(wristRest);
    const upper=new Group();
    const sleeve=fabricMesh(upper,sleeveGeometry(shoulder,elbowRest,side),shirt);sleeve.position.copy(shoulder);
    const upperPose=joint(parent,upper,shoulder,elbowRest,'driver-upper-arm');
    const hand=new Bone(),forearm=new Bone();parent.add(hand,forearm);
    hand.name='driver-grip-'+(high?'high':'low');hand.position.copy(anchor);
    forearm.name='driver-forearm';forearm.position.copy(elbowRest);
    forearm.quaternion.setFromUnitVectors(up,wristRest.clone().sub(elbowRest).normalize());
    const upperBone=new Bone();
    upperBone.position.copy(shoulder);
    upperBone.quaternion.setFromUnitVectors(up,elbowRest.clone().sub(shoulder).normalize());
    parent.add(upperBone);
    const fitPads=armSkin(parent,upperBone,forearm,hand,shoulder,elbowRest,wristRest,centre,orientation,side,armSkinMaterial,pivot,rest,wheelLocal,profile,releaseMaterial);
    const wrist=new Vector3(),elbow=new Vector3(),axis=new Vector3(),bend=new Vector3(),shoulderNow=new Vector3();
    return (t:number,angle:number)=>{
      const turn=Math.abs(angle),direction=Math.sign(angle),leading=direction*side>0;
      const first=leading?smoothstep(.52,1.35,turn):smoothstep(1.18,1.95,turn);
      const second=leading?smoothstep(1.77,2.38,turn):smoothstep(2.19,2.78,turn);
      const feed=-direction*(1.12*first+.87*second);
      const handTurn=track.sample(feed,hand.position);
      fitPads(hand.position,handTurn,feed);
      hand.position.applyQuaternion(pivot.quaternion).add(pivot.position);
      delta.copy(pivot.quaternion).multiply(feedRotation.setFromAxisAngle(steeringAxis,handTurn)).multiply(inverse);
      hand.quaternion.copy(delta);
      wrist.copy(wristOffset).applyQuaternion(delta).add(hand.position);
      shoulderNow.copy(shoulder);shoulderNow.y+=.0017*Math.sin(t*1.62+(high?.3:0));
      axis.subVectors(wrist,shoulderNow);const d=axis.length();axis.divideScalar(d);
      const along=Math.min(humerus,Math.max(0,(humerus*humerus-radius*radius+d*d)/(2*d)));
      bend.subVectors(elbowRest,shoulder);bend.addScaledVector(axis,-bend.dot(axis)).normalize();
      elbow.copy(shoulderNow).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,humerus*humerus-along*along)));
      upperPose(shoulderNow,elbow);
      upperBone.position.copy(shoulderNow);axis.subVectors(elbow,shoulderNow);
      upperBone.scale.y=axis.length()/humerus;upperBone.quaternion.setFromUnitVectors(up,axis.normalize());
      forearm.position.copy(elbow);axis.subVectors(wrist,elbow);forearm.scale.y=axis.length()/radius;
      forearm.quaternion.setFromUnitVectors(up,axis.normalize());
    };
  });
  const update=(t:number)=>{
    rotation.copy(inverse).multiply(pivot.quaternion);
    const angle=2*Math.atan2(rotation.z,rotation.w);
    for(const pose of arms)pose(t,angle);
  };
  update(0);return update;
}
