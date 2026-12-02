import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Box3, DataTexture, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { createVehicles } from '../src/world/vehicles';
import { createWorkPickup } from '../src/world/work-pickup';
import { createTrafficRoute } from '../src/world/traffic-route';
import { layout } from '../src/world/layout';
import { prepareVehicleAsset } from '../src/world/vehicle-asset';

const environment={time:42,delta:0,weather:'noon' as const,wind:.5,wetness:0,sunDirection:new Vector3(0,1,0)};

async function withCanvas(fn:()=>void|Promise<void>) {
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{value:{createElement:()=>createCanvas(512,256)},configurable:true});
  try{await fn();}finally{if(old)Object.defineProperty(globalThis,'document',old);else Reflect.deleteProperty(globalThis,'document');}
}

test('the working pickup has an open, loaded bed, physical glazing and four tires on the contact plane',()=>withCanvas(()=>{
  const pickup=createWorkPickup(149);pickup.group.updateMatrixWorld(true);
  const bound=new Box3().setFromObject(pickup.group),size=bound.getSize(new Vector3());
  assert.ok(size.x>2.16&&size.x<2.28&&size.y>1.76&&size.y<1.86&&size.z>5.26&&size.z<5.40);
  assert.ok(Math.abs(bound.min.y)<.001);assert.equal(pickup.wheels.length,4);
  const body=pickup.group.children.find(o=>o instanceof Group&&!pickup.wheels.includes(o))!;
  const hit=(from:Vector3,direction:Vector3)=>new Raycaster(from,direction).intersectObject(body,true);
  const down=new Vector3(0,-1,0);
  const bed=hit(new Vector3(-.23,2,-1.47),down)[0];
  assert.ok(bed.point.y>.728&&bed.point.y<.766,'unobstructed bed floor must sit below the rail');
  const plank=hit(new Vector3(.17,2,-1.46),down)[0];
  assert.ok(plank.point.y>.82&&plank.point.y<.85,'cargo must rest on the bed instead of intersecting it');
  assert.ok(hit(new Vector3(0,2,.16),down)[0].point.y>1.80,'cab roof must sit above the open bed');
  const rear=hit(new Vector3(.31,1.45,-2.3),new Vector3(0,0,1));
  assert.ok(rear.some(h=>(h.object as Mesh).material instanceof MeshStandardMaterial&&((h.object as Mesh).material as MeshStandardMaterial).name==='pickup-cab-glass'));
  for(const wheel of pickup.wheels){
    assert.ok(Math.abs(new Box3().setFromObject(wheel).min.y)<.001);
    assert.equal(wheel.rotation.order,'YXZ');
  }
  let meshes=0;pickup.group.traverse(o=>{if(o instanceof Mesh)meshes++;});
  assert.ok(meshes<=32,'keep the independent wheel and body material batches bounded');
}));

test('pickup, lead sedan, supply truck and hero maintain separation through every turn of the shared loop',()=>withCanvas(async()=>{
  const root=new URL('../public/assets/vehicles/carconcept/',import.meta.url);
  const asset=await prepareVehicleAsset({
    gltf:await readFile(new URL('CarConcept.gltf',root),'utf8'),
    loadBuffer:async uri=>{const bytes=await readFile(new URL(uri,root));return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;},
    loadTexture:async uri=>{
      const image=await loadImage(await readFile(new URL(uri,root))),context=createCanvas(image.width,image.height).getContext('2d');
      context.drawImage(image,0,0);
      return new DataTexture(new Uint8Array(context.getImageData(0,0,image.width,image.height).data),image.width,image.height);
    },
  });
  assert.equal(asset.state,'ready',asset.error);
  const vehicles=createVehicles(layout),route=createTrafficRoute(layout);
  const pickup=vehicles.group.getObjectByName('Ochre long-bed work pickup')!,sedan=vehicles.group.getObjectByName('original-sedan-LC 276')!;
  const truck=vehicles.group.getObjectByName('Tidehouse marine supply truck')!,wheels=pickup.children.filter(o=>o.name==='pickup-wheel');
  assert.ok(pickup&&sedan&&truck&&wheels.length===4);
  const parked=vehicles.group.getObjectByName('Marina maintenance pickup')!;
  assert.ok(parked.position.x<-63&&Math.abs(parked.position.z+33.875)<.2);
  vehicles.update(environment);
  assert.ok(pickup.position.z>-23.5&&pickup.position.z<-22.9&&Math.cos(pickup.rotation.y)>.99,'V2 must see the loaded tailgate on the near lane');
  assert.ok(sedan.position.z-pickup.position.z>35&&sedan.position.z-pickup.position.z<41);
  assert.ok(truck.position.z>-19&&truck.position.z<-16&&Math.cos(truck.rotation.y)<-.99);
  const roll=wheels[0].rotation.x;
  vehicles.update({...environment,time:42.1});
  assert.ok(Math.abs(wheels[0].rotation.x-roll-.73/.357)<.001,'tire rollout must match distance advanced');

  // Mirror-inclusive vehicle envelopes. SAT on both orientations accommodates side-by-side passing.
  const fleet=[
    {car:vehicles.hero,x:1.30,z:2.59},{car:pickup,x:1.13,z:2.70},
    {car:sedan,x:1.19,z:2.43},{car:truck,x:1.27,z:2.97},
  ];
  let leastGap=Infinity,steered=false;
  for(let time=0;time<route.circuitTravel/7.3+.04;time+=1/30){
    vehicles.update({...environment,time});
    const poses=fleet.map(v=>{
      const a=v.car.rotation.y;
      return {...v,right:[Math.cos(a),-Math.sin(a)],forward:[Math.sin(a),Math.cos(a)]};
    });
    const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1];
    for(let i=0;i<poses.length;i++)for(let j=0;j<i;j++){
      const a=poses[i],b=poses[j],d=[b.car.position.x-a.car.position.x,b.car.position.z-a.car.position.z];
      const gap=Math.max(...[a.right,a.forward,b.right,b.forward].map(n=>Math.abs(dot(d,n))
        -a.x*Math.abs(dot(a.right,n))-a.z*Math.abs(dot(a.forward,n))-b.x*Math.abs(dot(b.right,n))-b.z*Math.abs(dot(b.forward,n))));
      leastGap=Math.min(leastGap,gap);
    }
    if(Math.abs(pickup.position.z)>155.2){
      const radiusLimit=8.85,centerX=layout.roadX(Math.sign(pickup.position.z)*155);
      for(const side of [-1,1])for(const end of [-1,1]){
        const x=side*1.13,z=end*2.7,a=pickup.rotation.y;
        const wx=pickup.position.x+Math.cos(a)*x+Math.sin(a)*z,wz=pickup.position.z-Math.sin(a)*x+Math.cos(a)*z;
        if(Math.abs(wz)>155)assert.ok(Math.hypot(wx-centerX,wz-Math.sign(wz)*155)<radiusLimit,'keep pickup corners inside the turning bulb');
      }
      assert.ok(wheels[0].rotation.y===0&&wheels[2].rotation.y===0);
      if(Math.abs(wheels[1].rotation.y-wheels[3].rotation.y)>.025)steered=true;
    }
  }
  assert.ok(leastGap>.65,'conservative minimum vehicle envelope separation '+leastGap+' m');
  assert.ok(steered,'front wheels must use distinct inner and outer turn angles');
  vehicles.dispose?.();
}));
