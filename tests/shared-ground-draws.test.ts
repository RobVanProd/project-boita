import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { shareGroundDraws } from '../src/renderer/shared-ground-draws';

test('shared ground draws retain original cell transforms, culling and visible prefixes', () => {
  const root=new Group(), scene=new Scene(), material=new MeshBasicMaterial(), shape=new BoxGeometry();
  const camera=new PerspectiveCamera(70,1,0.1,100);
  camera.position.z=10;camera.updateMatrixWorld();
  scene.add(root);
  function cell(name:string, x:number, count:number, lod:number) {
    const mesh=new InstancedMesh(shape,material,count);
    mesh.name=name;
    for(let i=0;i<count;i++) mesh.setMatrixAt(i,new Matrix4().makeTranslation(x,i*.02,0));
    mesh.computeBoundingSphere();
    mesh.onBeforeRender=()=>{mesh.count=lod;};
    root.add(mesh);
    return mesh;
  }
  const a=cell('A',0,5,3), b=cell('B',1,4,2), far=cell('far',300,6,6), caster=cell('caster',0,3,2);
  caster.castShadow=true;
  const draws:number[][]=[];
  class Encoder {drawIndexed(...args:number[]){draws.push(args);}}
  const encoder=new Encoder();
  const backend={get:()=>({currentPass:encoder}),draw:({object}:{object:InstancedMesh}, info:{render:{drawCalls:number}})=>{
    encoder.drawIndexed(36,object.count,0,0,0);info.render.drawCalls++;
  }};
  const native=backend.draw, renderer={backend} as unknown as WebGPURenderer;
  const dispose=shareGroundDraws(renderer,root,[a,b,far,caster]);
  const mesh=root.children.find(o=>o!==caster) as InstancedMesh;
  assert.equal(root.children.length,2);
  assert.deepEqual(Array.from(mesh.instanceMatrix.array),[...a.instanceMatrix.array,...b.instanceMatrix.array,...far.instanceMatrix.array]);
  const info={render:{drawCalls:0}};
  mesh.onBeforeRender({} as WebGLRenderer,scene,camera,shape,material,root);
  backend.draw({object:mesh},info);
  assert.deepEqual(draws,[[36,3,0,0,0],[36,2,0,0,5]]);
  assert.deepEqual([a.count,b.count,far.count,mesh.count,info.render.drawCalls],[5,4,6,5,2]);
  assert.equal(Object.hasOwn(encoder,'drawIndexed'),false);
  mesh.onAfterRender({} as WebGLRenderer, scene, camera, shape, material, root);
  assert.equal(mesh.count,15, 'offline reads see every authored instance after the draw');
  camera.position.x=300;camera.updateMatrixWorld();
  mesh.onBeforeRender({} as WebGLRenderer,scene,camera,shape,material,root);
  backend.draw({object:mesh},info);
  assert.deepEqual(draws.at(-1),[36,6,0,0,9]);
  far.visible=false;
  mesh.onBeforeRender({} as WebGLRenderer,scene,camera,shape,material,root);
  const count=draws.length;
  backend.draw({object:mesh},info);assert.equal(draws.length,count);
  assert.equal(mesh.count,0);
  dispose();assert.equal(backend.draw,native);
  assert.deepEqual(new Set(root.children),new Set([a,b,far,caster]));
});


test('non-indexed ground keeps native vertex offset and restores an instrumented encoder after a thrown draw', () => {
  const root = new Group(), scene = new Scene();
  const geometry = new BoxGeometry().toNonIndexed();
  const material = new MeshBasicMaterial();
  const a = new InstancedMesh(geometry, material, 2), b = new InstancedMesh(geometry, material, 3);
  a.frustumCulled = b.frustumCulled = false;
  root.add(a, b);
  const camera = new PerspectiveCamera(), draws: number[][] = [];
  const original = (...args: number[]) => {draws.push(args);};
  const encoder = {draw: original};
  const backend = {
    get: () => ({currentPass: encoder}),
    draw: (_item: unknown, _info: unknown) => {encoder.draw(24, 5, 3, 0); throw Error('native error');},
  };
  const before = Object.getOwnPropertyDescriptor(encoder, 'draw');
  const release = shareGroundDraws({backend} as unknown as WebGPURenderer, root, [a, b]);
  const batch = root.children[0] as InstancedMesh;
  batch.onBeforeRender({} as WebGLRenderer, scene, camera, geometry, material, root);
  assert.throws(() => backend.draw({object: batch}, {render: {drawCalls: 0}}), /native error/);
  assert.deepEqual(draws, [[24, 2, 3, 0], [24, 3, 3, 2]]);
  assert.deepEqual(Object.getOwnPropertyDescriptor(encoder, 'draw'), before);
  release();
  release();
  assert.deepEqual(root.children, [a, b]);
});
