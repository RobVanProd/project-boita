import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, Texture, TextureLoader } from 'three';
import { uniform } from 'three/tsl';
import { layout } from '../src/world/layout';
import { buildTerrainTiles } from '../src/world/terrain-grid';
import { addRoadsideWalk } from '../src/world/sidewalk';
import { vergeDepositGeometry } from '../src/world/verge-deposits';

test('organic deposits follow the real ten-metre bank and poured slab, with separated pockets and a clear walking track', () => {
  const prior=TextureLoader.prototype.load;
  TextureLoader.prototype.load=function(url:string){const t=new Texture<HTMLImageElement>();t.name=url;return t;};
  try{
    const raw=new Group();
    const wetness=addRoadsideWalk(raw,layout,uniform(0));
    const walk=raw.children.find(o=>o instanceof Mesh && o.material.name==='walk-brushed-concrete') as Mesh;
    const slab=raw.children.find(o=>o instanceof Mesh && o.material.name==='deposited-leaf-litter-slab') as Mesh;
    const terrain=buildTerrainTiles(layout,520,660,400,400,-8,0);
    const turf=vergeDepositGeometry(layout,terrain,'turf');
    assert.ok(slab.material instanceof MeshStandardMaterial);
    assert.equal(slab.material.map?.name,'/assets/pbr/dry_decay_leaves_diff_1k.jpg');
    assert.equal(slab.material.roughnessMap?.name,'/assets/pbr/dry_decay_leaves_rough_1k.jpg');
    assert.equal(slab.material.normalMap?.name,'/assets/pbr/dry_decay_leaves_nor_gl_1k.jpg');
    wetness(1);assert.ok(slab.material.roughness<.8);wetness(0);assert.equal(slab.material.roughness,1);
    for(const [side,g,supports] of [['slab',slab.geometry,[walk.geometry]],['turf',turf,terrain]] as [string,BufferGeometry,BufferGeometry[]][]){
      assert.ok(g.userData.leaves>55 && g.userData.stems>100);
      assert.equal(g.userData.pockets,side==='turf'?9:0);
      assert.ok(g.index!.count/3<3500);
      const rays=new Raycaster();rays.ray.direction.set(0,-1,0);
      const m=new MeshBasicMaterial({side:DoubleSide});
      const surfaces=supports.map(geo=>new Mesh(geo,m));
      const p=g.getAttribute('position'),uv=g.getAttribute('uv');
      for(let i=0;i<p.count;i++){
        const x=p.getX(i), y=p.getY(i), z=p.getZ(i), d=x-layout.roadX(z)-6.21;
        assert.ok(z>=-26.8 && z<=-16.8);
        assert.ok(side==='turf'?d>0 && d<.65:d<0 && d>-.5);
        assert.ok(Number.isFinite(uv.getX(i)+uv.getY(i)));
        if(i%19===0){
          rays.ray.origin.set(x,5,z);
          const hit=rays.intersectObjects(surfaces,false)[0];
          assert.ok(hit && y-hit.point.y>=.00055 && y-hit.point.y<=.026,'deposit should touch the supporting surface at its authored thickness');
        }
      }
      m.dispose();
    }
  }finally{TextureLoader.prototype.load=prior;}
});
