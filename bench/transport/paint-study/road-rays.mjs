import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {Texture,Vector3,Vector2,PerspectiveCamera,Matrix4,Raycaster,DoubleSide} from 'three';
import {computeBoundsTree,acceleratedRaycast} from 'three-mesh-bvh';
import {loadImage} from '@napi-rs/canvas';
import {instantiateVehicleAsset,prepareVehicleAsset} from '../../../src/world/vehicle-asset.ts';
const base='public/assets/vehicles/carconcept/';
const report=await prepareVehicleAsset({basePath:base,gltf:await readFile(base+'CarConcept.gltf','utf8'),loadBuffer:async f=>Uint8Array.from(await readFile(base+f)).buffer,loadTexture:async f=>new Texture(await loadImage(await readFile(base+f)))});
if(report.state!=='ready') throw Error(report.error);
const dir=process.argv[2];
if (!dir) throw Error('Supply an output directory relative to the repository root.');
await mkdir(dir,{recursive:true});
const data=JSON.parse(gunzipSync(await readFile(process.argv[3] ?? 'docs/media/hero-paint/road-visibility/registered-inputs.json.gz')).toString('utf8'));
const archived=data;
const rig=instantiateVehicleAsset().group;
const m=new Matrix4().fromArray(archived.rig);m.decompose(rig.position,rig.quaternion,rig.scale);rig.updateMatrixWorld(true);
const opaque=[];
rig.traverse(o=>{if(!o.isMesh||Array.isArray(o.material)||o.material.transparent)return;
  o.geometry.computeBoundsTree=computeBoundsTree;o.geometry.computeBoundsTree();o.raycast=acceleratedRaycast;opaque.push(o);
});
const lamp=data.scene.original[data.scene.follow];
const from=new Vector3().fromArray(lamp.p), axis=new Vector3().fromArray(lamp.target).sub(from).normalize(), side=axis.clone().cross(new Vector3(0,1,0)).normalize();
const sources=[-1,1].map(s=>from.clone().addScaledVector(side,s*lamp.halfSpacing));
const ray=new Raycaster();ray.firstHitOnly=true;
function hit(source,p,epsilon){
 ray.set(source,p.clone().sub(source).normalize());ray.near=.03;ray.far=source.distanceTo(p)-epsilon;
 const hits=ray.intersectObjects(opaque,false);const h=hits[0];return h?{m:h.object.material.name,dist:h.distance}:null;
}
const rows=data.rows.map(r=>{const p=new Vector3().fromArray(r.xyz);const hits=sources.map(s=>hit(s,p,.03));return {...r,hits,forward:p.clone().sub(from).dot(axis),lateral:p.clone().sub(from).dot(side)};});
const reference=data.originalPlane;
let differences=0;for(const r of reference.rows){const p=new Vector3().fromArray(r,2);if(sources.some((s,i)=>Boolean(hit(s,p,.03))===Boolean(r[5+i])))differences++;}
await writeFile(dir+'/shadow-rays.json',JSON.stringify({opaque:opaque.length,oldPlaneCount:reference.rows.length,oldPlaneDisagreements:differences,sourceOrigins:sources.map(l=>l.toArray()),lamp,rows}));
console.log(rows.length,'native road rays,',opaque.length,'opaque meshes',differences,'disagreements with prior controlled plane; intersections',rows.filter(r=>r.hits.some(Boolean)).length,'two',rows.filter(r=>r.hits.every(Boolean)).length);
const camera=new PerspectiveCamera(); camera.matrixWorld.fromArray(archived.camera);
camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
camera.projectionMatrix.fromArray(archived.lens);camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
const eye=new Vector3().setFromMatrixPosition(camera.matrixWorld);
const classified=reference.rows.map(r=>{
 const world=new Vector3(...r.slice(2,5)),image=world.clone().project(camera);
 const x=Math.floor((image.x+1)*960),y=Math.floor((1-image.y)*540);
 const fromCamera=hit(eye,world,.03);
 return{pixel:[x,y],inFrame:image.z>=-1&&image.z<=1&&x>=0&&x<1920&&y>=0&&y<1080,heroObscures:!!fromCamera,visibleLights:[r[5],r[6]],forward:r[0],lat:r[1]};
});
const screenRay=new Raycaster(),ground=[],height=2.676,up=new Vector3(0,1,0);
for(let y=390;y<1080;y+=3)for(let x=0;x<1920;x+=3){
 screenRay.setFromCamera(new Vector2((x+.5)/960-1,1-(y+.5)/540),camera);
 const denom=screenRay.ray.direction.dot(up);if(denom>=-.001)continue;
 const point=screenRay.ray.at((height-eye.y)/denom,new Vector3());
 const r=point.clone().sub(from).dot(axis);
 if(r<18||r>55||Math.abs(point.x-(-34+9*Math.sin(point.z/108)))>4.225)continue;
 const v=sources.map(src=>!!hit(src,point,.03));
 if(v[0]||v[1]){
  const occ=hit(eye,point,.03);
  ground.push([x,y,Number(!!occ),Number(v[0]),Number(v[1]),...point.toArray()]);
 }
}
await writeFile(dir+'/projected-plane.json',JSON.stringify({original:classified,ground,step:3,height,sourceRange:[18,55],disclaimer:'Additional scene occluders are not tested by this supplemental image-space plane.'}));
console.log('native camera projection ready, potentially blocked ground cells',ground.length);
