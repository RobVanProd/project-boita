import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3} from 'three';
import {MeshPhysicalNodeMaterial, type WebGPURenderer} from 'three/webgpu';
import {vec3} from 'three/tsl';
import {WindshieldReflections, windshieldFrame} from '../src/atmosphere/windshield-reflections';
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
