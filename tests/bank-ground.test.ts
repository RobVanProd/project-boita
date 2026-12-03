import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { bankGround } from '../src/world/bank-ground';
import { bankDeposits, bankWeightAt, workshopFloorWeight } from '../src/world/woodland-footprint';
import { layout } from '../src/world/layout';
import { workshopRunners } from '../src/vegetation/bank-runners';
import { placeWorkshopLeaves } from '../src/world/workshop-leaves';

test('bank roots interpolate the rendered diagonal across spatial cells',()=>{
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute([0,0,0,0,1,16,16,2,0,16,4,16],3));
  g.setIndex([0,1,2,2,1,3]);
  const floor=bankGround([g],{left:0,right:16,near:0,far:16});
  assert.equal(floor(8,8),1.5);
  assert.equal(floor(4,8),1);
  assert.equal(floor(12,12),2.75);
  assert.ok(Number.isNaN(floor(-1,0)));
});

test('oak deposits follow the world transforms of individual trees and exclude the paved road',()=>{
  const g=new BoxGeometry(8,5,8),m=new MeshBasicMaterial();
  const make=(split:boolean)=>{
    const group=new Group();group.position.x=-90;
    for(const placements of split?[[0],[13]]:[[0,13]]){
      const trees=new InstancedMesh(g,m,placements.length);trees.name='Coastal live oak: leaves';
      placements.forEach((dx,i)=>trees.setMatrixAt(i,new Matrix4().makeTranslation(dx,3,20)));
      group.add(trees);
    }
    return bankDeposits(layout,group);
  };
  const combined=make(false);
  assert.deepEqual(make(true),combined);
  assert.ok(bankWeightAt(combined,-90,20,0)>.9);
  assert.ok(bankWeightAt(combined,-77,20,0)>.9);
  assert.equal(bankWeightAt(combined,-68,20,0),0);
  assert.equal(bankWeightAt(combined,layout.roadX(20),20,1),0);
});

test('the yard understory shares its sampled soil mask and leaves the working area clear',()=>{
  const field=bankDeposits(layout,new Group());
  const covered=bankWeightAt(field,-96,-29,2);
  assert.ok(covered>.85,'The open western grove receives the new surveyed ground.');
  for(const [x,z] of [[-71,-25],[-65,-25],[-50,-21],[layout.roadX(20),20],[-6,-25]]){
    assert.equal(workshopFloorWeight(layout,x,z),0);
    assert.equal(bankWeightAt(field,x,z,2),0,'No new ground in the yard, on the road or across the road.');
  }
  const cells=workshopRunners(layout,field);
  const roots=[...cells.values()].flat();
  assert.ok(roots.length>1800&&roots.length<16000);
  for(const {x,z} of roots){
    assert.ok(workshopFloorWeight(layout,x,z)>=.045);
    assert.ok(x < -71.8 || z <= -54.8 || z >= 10.8);
    assert.ok(bankWeightAt(field,x,z,2)>0);
  }
  assert.deepEqual(workshopRunners(layout,field),cells);
});

test('curled litter follows uncovered terrain triangles and stays outside the yard',()=>{
  const canopy=new Group(),material=new MeshBasicMaterial();
  const crown=new InstancedMesh(new BoxGeometry(22,7,22),material,1);
  crown.name='Coastal live oak: leaves';
  crown.setMatrixAt(0,new Matrix4().makeTranslation(-89,8,-30));
  canopy.add(crown);
  const geometry=new BufferGeometry();
  const vertices=[[-122,-61],[-74,-61],[-74,2],[-122,2]];
  const grade=(x:number,z:number)=>2+x*.03-z*.01;
  geometry.setAttribute('position',new Float32BufferAttribute(vertices.flatMap(([x,z])=>[x,grade(x,z),z]),3));
  geometry.setIndex([0,2,1,0,3,2]);
  geometry.computeBoundingBox();
  const weights=bankDeposits(layout,canopy);
  const leaves=placeWorkshopLeaves(layout,[geometry],weights,material);
  assert.ok(leaves.reduce((sum,mesh)=>sum+mesh.geometry.userData.leaves,0)>200);
  for(const mesh of leaves){
    const p=mesh.geometry.getAttribute('position');
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),lift=p.getY(i)-grade(x,z);
      assert.ok(lift>.001 && lift<.030);
      assert.ok(workshopFloorWeight(layout,x,z)>.04);
      assert.ok(x < -71.8 || z <= -54.8 || z >= 10.8);
    }
    assert.equal(mesh.material,material);
    assert.equal(mesh.castShadow,false);
    assert.equal(mesh.receiveShadow,true);
  }
  assert.deepEqual(placeWorkshopLeaves(layout,[geometry],new Uint8Array(weights.length),material),[]);
});
