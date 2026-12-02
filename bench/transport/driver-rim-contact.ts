import { driverRimSurface } from './driver-rim-surface';
/** Minimum point-to-triangle distances from each digit of the articulated skin
 * to the imported steering rim. Source bone membership chooses the samples. */
import { readFile,writeFile } from 'node:fs/promises';
import { MeshStandardMaterial,SkinnedMesh,Texture,Vector3 } from 'three';
import { loadImage } from '@napi-rs/canvas';
import { fitDriverArms } from '../../src/world/driver-arms';
import { instantiateVehicleAsset,prepareVehicleAsset } from '../../src/world/vehicle-asset';

const [labels,out]=process.argv.slice(2);
const digit:number[]=JSON.parse(await readFile(labels,'utf8'));
const base='public/assets/vehicles/carconcept/';
const s=await prepareVehicleAsset({basePath:base,gltf:await readFile(base+'CarConcept.gltf','utf8'),
  loadBuffer:async f=>Uint8Array.from(await readFile(base+f)).buffer,loadTexture:async f=>new Texture(await loadImage(await readFile(base+f)) as unknown as HTMLImageElement)});
if(s.state!=='ready')throw Error(s.error);
const car=instantiateVehicleAsset()!;
const pose=fitDriverArms(car.group,car.steering,new MeshStandardMaterial(),new MeshStandardMaterial());
const rim=driverRimSurface(car.steering);
const arms=car.group.children.filter((o):o is SkinnedMesh=>o instanceof SkinnedMesh);
if(arms.length!==2)throw Error('Missing released skin or rim');
const rows=[];
const count=Number(process.argv[4]);
const angles=count>=3 ? Array.from({length:count},(_,i)=>-2.8+5.6*i/(count-1)) : [0,-.48,.49,-2.7,2.7];
for(const angle of angles){
  car.steering.quaternion.copy(car.steeringRest);car.steering.rotateZ(angle);pose(42);car.group.updateMatrixWorld(true);
  for(const [side,arm] of arms.entries()){
    if(arm.geometry.attributes.position.count!==digit.length)throw Error('Mismatched skin vertices');
    const distance:number[][]=Array.from({length:6},()=>[]);
    const penetration:number[][]=Array.from({length:6},()=>[]);
    const v=new Vector3();
    for(const [i,d] of digit.entries()){
      if(!d)continue;
      arm.getVertexPosition(i,v).applyMatrix4(arm.matrixWorld);
      const local=car.steering.worldToLocal(v.clone());
      const sample=rim.bvh.closestPointToPoint(local)!;
      const nearest=car.steering.localToWorld(sample.point).distanceTo(v),inside=rim.inside(local);
      if(inside)penetration[d].push(nearest*1000);
      distance[d].push(nearest*1000);
    }
    const position=Array.from({length:digit.length},(_,i)=>car.steering.worldToLocal(arm.localToWorld(arm.getVertexPosition(i,new Vector3()))));
    let faces=0,interiorFaces=0,faceDepth=0;
    const ii=arm.geometry.index!,centroid=new Vector3();
    for(let f=0;f<ii.count;f+=3) {
      const i=ii.getX(f),j=ii.getX(f+1),k=ii.getX(f+2);
      if(!digit[i]||!digit[j]||!digit[k])continue;
      centroid.copy(position[i]).add(position[j]).add(position[k]).divideScalar(3);faces++;
      if(!rim.inside(centroid))continue;
      interiorFaces++;faceDepth=Math.max(faceDepth,1000*rim.bvh.closestPointToPoint(centroid)!.distance);
    }
    rows.push({angle,hand:side?'high':'low',faces,interiorFaces,deepestFaceMm:faceDepth,digits:distance.slice(1).map((a,i)=>{
      a.sort((x,y)=>x-y);
      return {digit:i+1,samples:a.length,inside:penetration[i+1].length,maxDepthMm:Math.max(0,...penetration[i+1]),minMm:+a[0].toFixed(2),nearestDecileMm:+a[Math.floor(a.length*.1)].toFixed(2),within5mm:a.filter(d=>d<=5).length};
    })});
  }
}
await writeFile(out,JSON.stringify({definition:'Posed digit-vertex distance to combined rim triangles in millimetres. Digit 1 is the thumb. Face tests use centroids. Penetration requires odd crossing parity on three directions through the combined pivot-space rim. Coincident ray hits at a seam count once.',rows},null,2));
console.log(rows.length,"hand poses,",Math.max(...rows.flatMap(r=>r.digits.map(d=>d.maxDepthMm))),"mm greatest classified penetration.");
