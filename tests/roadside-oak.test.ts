import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {makeLiveOak} from '../src/vegetation/live-oak';
import {validateGeometry} from '../src/tools/validation';

test('each roadside oak shoot meets a terminal woody ring at its visible atlas stem',()=>{
  const original=makeLiveOak(801,false);
  const tree=makeLiveOak(801,false,true);
  try {
    assert.deepEqual(validateGeometry(tree.bark),[]);
    for(const attribute of ['position','uv','normal','color','bend'])
      assert.deepEqual(tree.leaves.attributes[attribute].array.slice(0,original.leaves.attributes[attribute].array.length),original.leaves.attributes[attribute].array);
    assert.equal(tree.leaves.index!.count,2*original.leaves.index!.count);
    const position=tree.bark.attributes.position,uv=tree.bark.attributes.uv;
    const ringCenters:Vector3[]=[];
    // Each connected tube carries ordered UV rings, with a duplicate position at u=1.
    for(let first=0;first<position.count;){
      let end=first+1;
      while(end<position.count && uv.getX(end)<1)end++;
      assert.ok(end<position.count && end-first>=4);
      const next=end+1;
      if(next===position.count || uv.getY(next)===0){
        const center=new Vector3();
        for(let v=first;v<end;v++)center.add(new Vector3().fromBufferAttribute(position,v));
        ringCenters.push(center.divideScalar(end-first));
      }
      first=next;
    }
    const leaf=tree.leaves.attributes.position;
    const corners=original.leaves.attributes.position.count;
    for(let i=0;i<corners;i+=4){
      const lowerLeft=new Vector3().fromBufferAttribute(leaf,i);
      const u=new Vector3().fromBufferAttribute(leaf,i+1).sub(lowerLeft);
      const v=new Vector3().fromBufferAttribute(leaf,i+3).sub(lowerLeft);
      const stem=lowerLeft.addScaledVector(u,250/512).addScaledVector(v,24/512);
      const shared=corners+i/4;
      assert.ok(stem.distanceToSquared(new Vector3().fromBufferAttribute(leaf,shared))<1e-10);
      assert.ok(Math.abs(tree.leaves.attributes.bend.getX(shared)-Math.min(1,leaf.getY(shared)/tree.height))<1e-6);
      assert.ok(ringCenters.some(c=>c.distanceToSquared(stem)<1e-10),'A textured stem has no wood at its base');
    }
    assert.ok(tree.bark.index!.count/3<35000,'The single near oak exceeded its geometry budget');
  }finally {
    original.bark.dispose();original.leaves.dispose();tree.bark.dispose();tree.leaves.dispose();
  }
});
