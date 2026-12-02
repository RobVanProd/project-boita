/** Compare all vertices of the released driver on the same turn and straight pose
 * that the normal traffic simulation uses. Native readbacks separately test its donor. */
import {readFile,writeFile} from 'node:fs/promises';
import {MeshStandardMaterial,SkinnedMesh,Texture,Vector3} from 'three';
import {loadImage} from '@napi-rs/canvas';
import {createTrafficReflectionDonor} from '../../src/atmosphere/traffic-reflection-donor';
import {fitDriverArms} from '../../src/world/driver-arms';
import {layout} from '../../src/world/layout';
import {createTrafficRoute,CRUISE_SPEED} from '../../src/world/traffic-route';
import {instantiateVehicleAsset,prepareVehicleAsset} from '../../src/world/vehicle-asset';

const destination=process.argv[2];
if(!destination)throw Error('Supply an output JSON filename');
const dir='public/assets/vehicles/carconcept/';
const status=await prepareVehicleAsset({basePath:dir,gltf:await readFile(dir+'CarConcept.gltf','utf8'),
  loadBuffer:async f=>Uint8Array.from(await readFile(dir+f)).buffer,
  loadTexture:async f=>new Texture(await loadImage(await readFile(dir+f)) as unknown as HTMLImageElement)});
if(status.state!=='ready')throw Error(status.error);
const car=instantiateVehicleAsset()!;
const poseArms=fitDriverArms(car.group,car.steering,new MeshStandardMaterial(),new MeshStandardMaterial());
const arms=car.group.children.filter((o):o is SkinnedMesh=>o instanceof SkinnedMesh);
if(arms.length!==2)throw Error('Expected both released arms');
const donors=arms.map(createTrafficReflectionDonor);
const route=createTrafficRoute(layout),phase=route.phaseAt(6,-1)-42*CRUISE_SPEED;
const rows:{time:number;side:number;steering:number;vertices:number;maxDistanceM:number;maxBindPoseOffsetM:number}[]=[];
for(const time of [10.3,42,46.3,68.05]) {
  const pose=route.sample(time,7.3,phase);
  car.group.position.copy(pose.position);car.group.rotation.y=pose.heading;
  const steering=-7*Math.atan(car.wheelbase*pose.curvature);
  car.steering.quaternion.copy(car.steeringRest);car.steering.rotateZ(steering);
  poseArms(time);car.group.updateMatrixWorld(true);
  for (const [side,arm] of arms.entries()) {
    const donor=donors[side];
    donor.matrix.copy(arm.matrixWorld);donor.matrixWorldNeedsUpdate=true;donor.updateMatrixWorld(true);
    const src=new Vector3(), refl=new Vector3(), rest=new Vector3();
    const pos=arm.geometry.attributes.position;
    let maxDistanceM=0, maxBindPoseOffsetM=0;
    for(let i=0;i<pos.count;i++){
      arm.getVertexPosition(i,src);rest.fromBufferAttribute(pos,i);
      maxBindPoseOffsetM=Math.max(maxBindPoseOffsetM,src.distanceTo(rest));
      src.applyMatrix4(arm.matrixWorld);
      donor.getVertexPosition(i,refl).applyMatrix4(donor.matrixWorld);
      maxDistanceM=Math.max(maxDistanceM,src.distanceTo(refl));
    }
    rows.push({time,side,steering,vertices:pos.count,maxDistanceM,maxBindPoseOffsetM});
  }
}
if(rows.some(r=>r.maxDistanceM>.0001)|| ![0,1].every(side=>rows.some(r=>r.side===side&&r.maxBindPoseOffsetM>.01)))throw Error('Released arm mismatch or missing articulation');
await writeFile(destination,JSON.stringify(rows,null,2)+'\n');console.log(rows);
