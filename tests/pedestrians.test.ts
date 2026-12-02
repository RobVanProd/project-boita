import assert from 'node:assert/strict';
import test from 'node:test';
import { InstancedMesh, InterleavedBufferAttribute, Matrix4, Vector3 } from 'three';
import type { EnvironmentState } from '../src/core/types';
import { layout } from '../src/world/layout';
import { createPedestrians } from '../src/world/pedestrians';

const env:EnvironmentState={time:0,delta:0,weather:'noon',wind:.52,wetness:0,sunDirection:new Vector3(0,1,0)};
const at=(mesh:InstancedMesh,i:number)=>{
  const matrix=new Matrix4();mesh.getMatrixAt(i,matrix);
  return new Vector3().setFromMatrixPosition(matrix);
};

test('residents stay on their authored surfaces and walkers alternate locked sole contacts through a complete return',()=>{
  const residents=createPedestrians(layout),shoes=residents.group.getObjectByName('residents-shoe') as InstancedMesh;
  const ids=shoes.userData.wearers as string[],ground=[2.814+.012*(5.27-4.48)/1.75,2.814+.012*(5.60-4.48)/1.75,2.69,2.69,1.18,1.18,1.18];
  const strikes=new Array<number>(6).fill(0);
  let previous:Vector3[]=[];
  for(let i=0;i<=96*24;i++){
    residents.update({...env,time:i/24});
    const feet=Array.from({length:14},(_,j)=>at(shoes,j));
    for(let j=0;j<feet.length;j++){
      const p=feet[j],agent=Math.floor(j/2),lift=p.y-ground[agent];
      assert.ok(lift>-.001&&lift<.14,ids[agent]+' sole height');
      if(agent<2){
        const lateral=p.x-layout.roadX(p.z);
        assert.ok(lateral>4.72&&lateral<5.98,ids[agent]+' leaves safe sidewalk');
        assert.ok(p.z>=-23.24&&p.z<=67.24);
      }else if(agent===2){
        assert.ok(p.x>-47.1&&p.x<-46.2&&p.z>-35.26&&p.z<-13.74,'service writer must stay clear of the shop facade, parked cars and road');
      }else if(agent===3){
        assert.ok(p.x<-56.30&&p.x>-56.8&&p.z>-20.05&&p.z<-19.45,'mechanic must stand beside the outboard');
      }else if(agent===4){
        assert.ok(p.z>53.60&&p.z<56.35&&p.x>47.9&&p.x<49,'linehand must remain on the main pier');
      }else {
        assert.ok(p.z>67.17&&p.z<68.83&&p.x>54.4&&p.x<56.4,'visitors must remain on the side pier');
      }
      if(!previous.length)continue;
      const before=previous[j],wasGrounded=before.y<ground[agent]+.00015;
      const grounded=lift<.00015;
      if(agent<3&&grounded&&!wasGrounded)strikes[j]++;
      if(wasGrounded&&grounded)assert.ok(Math.hypot(p.x-before.x,p.z-before.z)<.002,'sliding stance foot: '+ids[agent]);
      if(agent>=3)assert.ok(p.distanceTo(before)<.0001,'stationary resident drifts');
    }
    for(let agent=0;agent<3;agent++)assert.ok(Math.min(feet[2*agent].y,feet[2*agent+1].y)-ground[agent]<.0002,'there must be a supporting leg');
    previous=feet;
  }
  assert.ok(strikes.every(count=>count>63),'both feet must complete repeated swing/stance cycles');
  residents.dispose!();
});

test('batched residents cast shadows, fit the allocated instances and exactly reproduce a scrubbed pose',()=>{
  const residents=createPedestrians(layout),meshes=residents.group.children as InstancedMesh[];
  assert.equal(residents.assets[0].count,7);assert.equal(meshes.length,7);
  const snapshot=()=>meshes.map(m=>Array.from(m.instanceMatrix.array.slice(0,m.count*16)));
  for(const mesh of meshes){
    assert.ok(mesh.isInstancedMesh&&mesh.castShadow&&mesh.receiveShadow);
    assert.ok(mesh.count>0&&mesh.count<=mesh.instanceMatrix.count);
  }
  residents.update({...env,time:42});const a=snapshot();
  residents.update({...env,time:42.26});assert.notDeepEqual(a,snapshot());
  residents.update({...env,time:42});assert.deepEqual(a,snapshot());
  assert.ok(a.flat().every(Number.isFinite));
  residents.dispose!();
});

test('each resident batch exposes the rendered pose from the preceding frame, then settles on freeze',()=>{
  const residents=createPedestrians(layout),meshes=residents.group.children as InstancedMesh[];
  const histories=meshes.map(mesh=>{
    const columns=Array.from({length:4},(_,i)=>mesh.geometry.getAttribute('previousResidentColumn'+i) as InterleavedBufferAttribute);
    const history=columns[0].data;
    assert.equal(history.stride,16);
    columns.forEach((a,i)=>{assert.equal(a.data,history);assert.equal(a.offset,4*i);assert.equal(a.itemSize,4);});
    return history;
  });
  const current=()=>meshes.map(mesh=>Array.from(mesh.instanceMatrix.array.subarray(0,16*mesh.count)));
  const previous=()=>histories.map((h,i)=>Array.from(h.array.subarray(0,16*meshes[i].count)));
  const versions=()=>histories.map(h=>h.version);
  const initial=current();assert.deepEqual(previous(),initial);
  residents.update({...env,time:42});
  assert.deepEqual(previous(),initial);
  const moving=current();assert.notDeepEqual(moving,initial);
  residents.update({...env,time:42.1});
  assert.deepEqual(previous(),moving);
  const final=current();assert.notDeepEqual(final,moving);
  const beforeFreeze=versions();
  residents.update({...env,time:42.1});
  assert.deepEqual(previous(),final);
  const settled=versions();assert.ok(settled.every((v,i)=>v>beforeFreeze[i]));
  residents.update({...env,time:42.1});
  assert.deepEqual(previous(),final);assert.deepEqual(versions(),settled);
  residents.dispose!();
});
