import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { bankGround } from '../src/world/bank-ground';
import { bankDeposits, bankWeightAt } from '../src/world/woodland-footprint';
import { layout } from '../src/world/layout';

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
