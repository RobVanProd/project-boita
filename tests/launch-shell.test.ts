import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry,Vector3 } from 'three';
import { launchShell } from '../src/water/launch-shell';

test('painted hull and cockpit liner form one closed, outward-oriented shell',()=>{
  const {exterior,interior}=launchShell();
  const edges=new Map<string,{count:number;balance:number}>(),a=new Vector3(),b=new Vector3(),c=new Vector3();
  let volume=0;
  function check(geometry:BufferGeometry) {
    const p=geometry.getAttribute('position'),index=geometry.index,n=index?.count??p.count;
    for(let i=0;i<n;i+=3){
      for(const [j,v] of [a,b,c].entries())v.fromBufferAttribute(p,index?index.getX(i+j):i+j);
      const points=[a,b,c].map(v=>[v.x,v.y,v.z].join(','));
      for(let j=0;j<3;j++){
        const from=points[j],to=points[(j+1)%3],forward=from<to,key=forward?from+'|'+to:to+'|'+from;
        assert.notEqual(from,to,'zero-length shell edge');
        const edge=edges.get(key)??{count:0,balance:0};
        edge.count++;edge.balance+=forward?1:-1;edges.set(key,edge);
      }
      assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).lengthSq()>1e-14,'degenerate panel');
      volume+=a.dot(b.clone().cross(c))/6;
    }
  }
  check(exterior);check(interior);
  for(const [k,e] of edges)assert.deepEqual(e,{count:2,balance:0},'unsealed or overlapping edge '+k);
  assert.ok(volume>0,'exterior winding');
  exterior.dispose();interior.dispose();
});
