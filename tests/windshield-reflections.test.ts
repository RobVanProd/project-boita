import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector2, Vector3} from 'three';
import {MeshPhysicalNodeMaterial, type WebGPURenderer} from 'three/webgpu';
import {vec3} from 'three/tsl';
import {WindshieldReflections, windshieldFrame} from '../src/atmosphere/windshield-reflections';
import {WindshieldRayScene} from '../src/atmosphere/windshield-ray-scene';
import type {Atmosphere} from '../src/atmosphere/environment';

test('windshield fit weights surface area across triangles',()=>{
  const pane=new PlaneGeometry(1.4,.6,5,2).rotateX(-Math.PI/4).translate(1,2,3);
  const frame=windshieldFrame(pane);
  assert.ok(frame.center.distanceTo(new Vector3(1,2,3))<1e-6);
  assert.ok(frame.normal.distanceTo(new Vector3(0,Math.SQRT1_2,Math.SQRT1_2))<1e-6);
});

test('off-camera donors use current transforms and visibility, static depth and source environment survive capture',()=>{
  const scene=new Scene(),cars=new Group(),hero=new Group(),truck=new Group(),geometry=new BoxGeometry(1,1,1);
  const surface=new MeshPhysicalNodeMaterial(),original=vec3(1);surface.envNode=original;
  const pane=new Mesh(new PlaneGeometry(1.4,.6).rotateX(-Math.PI/2),surface);
  hero.add(pane);cars.add(hero,truck);scene.add(cars);
  const target=new Mesh(geometry,new MeshBasicMaterial());truck.add(target);truck.position.set(0,4,0);
  const wall=new Mesh(geometry,new MeshBasicMaterial());wall.position.set(0,2.8,0);scene.add(wall);
  let renders=0;const states:{x:number;geo:boolean;blocker:boolean}[]=[];
  const nearGeometry=geometry.clone();
  const r={getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getMRT:()=>null,
    getClearColor:(dest:unknown)=>dest,getClearAlpha:()=>1,setMRT(){},setRenderTarget(){},setClearColor(){},autoClear:false,
    render(capture:Scene){
      renders++;const body=capture.children.find(o=>o.userData.windshieldDonor) as Mesh;
      states.push({x:body.matrix.elements[12],geo:body.geometry===nearGeometry,blocker:capture.children.some(o=>o instanceof Mesh&&!o.userData.windshieldDonor&&o.matrix.elements[13]===2.8)});
    },
  };
  const air={sun:new DirectionalLight(),hemisphere:new HemisphereLight()} as Atmosphere;
  const system=new WindshieldReflections(r as unknown as WebGPURenderer,scene,pane,cars,[wall],air);
  const camera=new PerspectiveCamera(40,1,.1,50);camera.position.set(0,2,.01);camera.lookAt(0,0,0);
  system.prepare(camera);assert.deepEqual(states[0],{x:0,geo:false,blocker:true});
  target.geometry=nearGeometry;truck.position.x=.4;system.prepare(camera);assert.deepEqual(states[1],{x:.4,geo:true,blocker:true});
  truck.visible=false;system.prepare(camera);truck.visible=true;camera.position.y=30;system.prepare(camera);
  camera.position.y=2;hero.visible=false;system.prepare(camera);
  hero.visible=true;scene.remove(cars);system.prepare(camera);
  assert.equal(renders,2);assert.equal(r.autoClear,false);
  system.dispose();assert.equal(surface.envNode,original);
});


test('curved-pane index selects nearby instances without changing source geometry or visibility',()=>{
  const geometry=new BoxGeometry(), material=new MeshBasicMaterial(), pane=new Mesh(geometry,material);
  const donor=new Mesh(geometry,material), proxy=donor.clone();
  donor.position.z=4; donor.updateMatrixWorld(); proxy.userData.windshieldDonor=true;
  const stand=new InstancedMesh(geometry,material,3);
  [2,90,-55].forEach((x,i)=>stand.setMatrixAt(i,new Matrix4().makeTranslation(x===2?0:x,0,2)));
  stand.updateMatrixWorld();
  const indices=geometry.index!.array.slice(), system=new WindshieldRayScene();
  const parts=[{source:stand,proxy:stand,ancestors:[{visible:true}]}];
  system.add(parts);
  system.update(pane,[{source:donor,proxy}]);
  assert.equal(system.stats.placements,2);
  const bytes=system.stats.geometryBytes;
  parts[0].ancestors[0].visible=false;
  system.update(pane,[{source:donor,proxy}]);
  assert.equal(system.stats.placements,1);
  assert.equal(system.stats.geometryBytes,bytes);
  assert.deepEqual(geometry.index!.array,indices);
  assert.equal(stand.visible,true);
  parts[0].ancestors[0].visible=true;
  donor.position.set(90,0,4);
  pane.position.set(90,0,0);
  donor.updateMatrixWorld();
  pane.updateMatrixWorld();
  system.update(pane,[{source:donor,proxy}]);
  assert.equal(system.stats.placements,2);
  system.remove(parts);
  system.update(pane,[{source:donor,proxy}]);
  assert.equal(system.stats.placements,1);
  system.dispose();
});


test('readiness submits both reflection passes, restores source culling and drains the queue before returning',async()=>{
  const scene=new Scene(),cars=new Group(),hero=new Group(),truck=new Group();
  const surface=new MeshPhysicalNodeMaterial();surface.envNode=vec3(1);
  const pane=new Mesh(new PlaneGeometry(1.4,.6).rotateX(-Math.PI/2),surface);
  const donor=new Mesh(new BoxGeometry(),new MeshBasicMaterial());truck.add(donor);
  truck.position.set(0,3,0);hero.add(pane);cars.add(hero,truck);scene.add(cars);
  const events:string[]=[];
  const renderer={initTexture(){}, getDrawingBufferSize:(v:Vector2)=>v.set(320,180),
    getRenderTarget:()=>null,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getMRT:()=>null,
    getClearColor:(dst:unknown)=>dst,getClearAlpha:()=>1,setMRT(){},setRenderTarget(){},setClearColor(){},autoClear:false,
    render(){events.push('render')},
  };
  const system=new WindshieldReflections(renderer as unknown as WebGPURenderer,scene,pane,cars,[],
    {sun:new DirectionalLight(),hemisphere:new HemisphereLight()} as Atmosphere,true);
  const eye=new PerspectiveCamera(40,16/9,.1,90);
  const alternate=donor.geometry.clone(), position=eye.position.clone();
  const proxy=system.capture.children.find(o=>o.userData.windshieldDonor)!;
  await system.prepareForInteraction(eye,[alternate],async()=>{events.push('drained')});
  assert.deepEqual(events,['render','render','drained']);
  assert.equal(proxy.frustumCulled,true);
  assert.equal(donor.frustumCulled,true);
  assert.deepEqual(eye.position,position);
  assert.ok(system.rays!.stats.pinnedGeometryBytes>0);
  assert.equal(system.rays!.stats.reservedFrameBytes,65536);
  system.dispose();
});
