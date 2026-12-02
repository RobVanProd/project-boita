import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTerrainTiles } from '../src/world/terrain-grid';
import { layout } from '../src/world/layout';

test('adaptive terrain matches neighbouring edges even when their interiors need different tessellation',()=>{
  const synthetic={...layout,heightAt:(x:number,z:number)=>x*.03+2.6*Math.exp(-((x-5)**2+(z+3)**2)/28)};
  const tiles=buildTerrainTiles(synthetic,128,64,128,64,0,0);
  assert.equal(tiles.length,2);
  function boundary(tile:typeof tiles[number]){
    const p=tile.getAttribute('position'),normal=tile.getAttribute('normal'),edge:number[][]=[];
    for(let i=0;i<p.count;i++)if(p.getX(i)===0)edge.push([p.getZ(i),p.getY(i),normal.getX(i),normal.getZ(i)]);
    return edge.sort((a,b)=>a[0]-b[0]);
  }
  assert.deepEqual(boundary(tiles[0]),boundary(tiles[1]));
  assert.ok(boundary(tiles[0]).length>3);
  const count=tiles.reduce((n,t)=>n+t.index!.count/3,0);
  assert.ok(count<128*64,'most of the flat test field should collapse');
  for(const t of tiles){
    const p=t.getAttribute('position'),ix=t.index!;
    for(let j=0;j<ix.count;j+=3){
      const a=ix.getX(j),b=ix.getX(j+1),c=ix.getX(j+2);
      const area=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-(p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
      assert.ok(area>0,'all ground triangles face upward');
      const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
      const y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
      assert.ok(Math.abs(y-synthetic.heightAt(x,z))<.08,'a simplified triangle must follow the grade');
    }
  }
});
