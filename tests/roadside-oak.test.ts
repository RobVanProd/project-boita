import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {stationFoliage,stationSprigGuides} from '../src/vegetation/station-oak-foliage';
import {makeLiveOak} from '../src/vegetation/live-oak';
import {validateGeometry} from '../src/tools/validation';

test('each roadside oak shoot meets a terminal woody ring at its visible atlas stem',()=>{
  const original=makeLiveOak(801,false);
  const tree=makeLiveOak(801,false,true);
  try {
    assert.deepEqual(validateGeometry(tree.bark),[]);
    assert.equal(tree.leaves.attributes.position.count,5*670);
    assert.equal(tree.leaves.index!.count,2*original.leaves.index!.count);
    const position=tree.bark.attributes.position,uv=tree.bark.attributes.uv;
    const ringCenters:Vector3[]=[];
    // Each connected tube carries ordered UV rings, with a duplicate position at u=1.
    for(let first=tree.bark.userData.scaffoldVertices;first<position.count;){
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
    // Weld UV seams by position, then require exactly two opposite uses of every
    // scaffold edge. Detached intersecting tubes would have open boundaries.
    const ids=new Map<string,number>(),edges=new Map<string,number[]>(),scaffold=tree.bark.userData.scaffoldTriangles;
    const corner=(idx:number)=>{
      const key=[position.getX(idx),position.getY(idx),position.getZ(idx)].join(',');
      if(!ids.has(key))ids.set(key,ids.size);return ids.get(key)!;
    };
    for(let i=0;i<3*scaffold;i+=3){
      const vertices=[0,1,2].map(j=>tree.bark.index!.getX(i+j));
      const points=vertices.map(v=>new Vector3().fromBufferAttribute(position,v));
      const area=points[1].sub(points[0]).cross(points[2].sub(points[0]));
      const smooth=vertices.reduce((v,id)=>v.add(new Vector3().fromBufferAttribute(tree.bark.attributes.normal,id)),new Vector3());
      assert.ok(area.lengthSq()>1e-16 && area.dot(smooth)>0,'Collapsed or inverted collar triangle');
      const face=vertices.map(corner);
      assert.equal(new Set(face).size,3);
      for(let j=0;j<3;j++){
        const a=face[j],b=face[(j+1)%3],key=a<b?a+','+b:b+','+a;
        if(!edges.has(key))edges.set(key,[]);
        edges.get(key)!.push(a<b?1:-1);
      }
    }
    for(const uses of edges.values())assert.deepEqual(uses.sort(),[-1,1]);
    const linked=Array.from({length:ids.size},()=>[] as number[]);
    for(const edge of edges.keys()){const [a,b]=edge.split(',').map(Number);linked[a].push(b);linked[b].push(a);}
    const seen=new Set([0]),queue=[0];
    for(let i=0;i<queue.length;i++)for(const v of linked[queue[i]])if(!seen.has(v)){seen.add(v);queue.push(v);}
    assert.equal(seen.size,ids.size,'All collars and major limbs share one connected skin');
    assert.equal(ids.size-edges.size+scaffold,2,'The scaffold has one closed genus-zero surface');
    assert.ok(tree.bark.index!.count/3<35000,'The single near oak exceeded its geometry budget');
  }finally {
    original.bark.dispose();original.leaves.dispose();tree.bark.dispose();tree.leaves.dispose();
  }
});

test('station crown has paired curved photographic sprays and retains its measured high-detail guides',async()=>{
  const tree=makeLiveOak(801,false,true),street=stationFoliage(tree.leaves,tree.height);
  try{
    assert.equal(stationSprigGuides(street),tree.leaves);
    assert.equal(street.index!.count/3,670*2*8);
    assert.deepEqual(validateGeometry(street),[]);
    const points=street.attributes.position;
    for(let i=0;i<points.count;i+=18){
      const p=(j:number)=>new Vector3().fromBufferAttribute(points,i+j);
      const center=p(4),a=p(0),face=p(2).sub(a).cross(p(6).sub(a)).normalize();
      assert.ok(Math.abs(center.sub(a).dot(face))>.02,'folded shoot was flattened');
    }
    const base=new URL('../public/assets/vegetation/station-oak/',import.meta.url);
    const provenance=JSON.parse(await readFile(new URL('source.json',base),'utf8'));
    const bytes=await readFile(new URL(provenance.output,base));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),provenance.outputSha256);
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],provenance.dimensions);
  }finally{tree.bark.dispose();street.dispose();}
});
