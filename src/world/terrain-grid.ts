import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { WorldLayout } from '../core/types';

import { refineBankTile } from './bank-bed';

interface Leaf { x:number; z:number; x1:number; z1:number }

/** Tessellate the authored height field once. Neighbouring leaf fans share all edge samples. */
export function buildTerrainTiles(layout:WorldLayout,width:number,depth:number,sx:number,sz:number,cx:number,cz:number) {
  const dx=width/sx, dz=depth/sz, ox=cx-width/2, oz=cz-depth/2;
  const columns=sx+1, heights=new Float32Array(columns*(sz+1));
  for(let z=0;z<=sz;z++) for(let x=0;x<=sx;x++) heights[z*columns+x]=layout.heightAt(ox+x*dx,oz+z*dz);
  const height=(x:number,z:number)=>heights[z*columns+x];
  const rows=new Map<number,Set<number>>(),cols=new Map<number,Set<number>>();
  const tiles:Leaf[][]=[];
  function corner(x:number,z:number) {
    if(!rows.has(z))rows.set(z,new Set());
    if(!cols.has(x))cols.set(x,new Set());
    rows.get(z)!.add(x);cols.get(x)!.add(z);
  }
  function split(x:number,z:number,x1:number,z1:number,leaves:Leaf[]) {
    const w=x1-x,h=z1-z;
    // Keep broad flat areas sparse, but retain centimetre-scale breaks in the grade near structures.
    let divide=w*dx>24 || h*dz>24;
    const a=height(x,z),b=height(x1,z),c=height(x,z1),d=height(x1,z1);
    for(let j=z;j<=z1&&!divide;j++) for(let i=x;i<=x1;i++){
      const u=(i-x)/w,v=(j-z)/h;
      const plane=u+v<1 ? a+(b-a)*u+(c-a)*v : d+(c-d)*(1-u)+(b-d)*(1-v);
      if(Math.abs(height(i,j)-plane)>.035){divide=true;break;}
    }
    if(divide && (w>1||h>1)){
      const xx=w>1 ? [x,x+Math.floor(w/2),x1] : [x,x1];
      const zz=h>1 ? [z,z+Math.floor(h/2),z1] : [z,z1];
      for(let j=1;j<zz.length;j++) for(let i=1;i<xx.length;i++) split(xx[i-1],zz[j-1],xx[i],zz[j],leaves);
      return;
    }
    leaves.push({x,z,x1,z1});corner(x,z);corner(x1,z);corner(x,z1);corner(x1,z1);
  }
  for(let z=0;z<sz;z+=64)for(let x=0;x<sx;x+=64){
    const leaves:Leaf[]=[];split(x,z,Math.min(sx,x+64),Math.min(sz,z+64),leaves);tiles.push(leaves);
  }
  return tiles.map(leaves=>{
    const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[];
    const vertices=new Map<number,number>();
    function vertex(x:number,z:number) {
      // Fan centres may lie half a sample from the source grid.
      const key=z*2*(2*sx+1)+2*x;
      const known=vertices.get(key);if(known!==undefined)return known;
      const X=ox+x*dx,Z=oz+z*dz;
      const y=layout.heightAt(X,Z);
      const nx=layout.heightAt(X-.16,Z)-layout.heightAt(X+.16,Z);
      const nz=layout.heightAt(X,Z-.16)-layout.heightAt(X,Z+.16);
      const length=Math.hypot(nx,.32,nz),id=positions.length/3;
      vertices.set(key,id);positions.push(X,y,Z);normals.push(nx/length,.32/length,nz/length);
      uvs.push(X,Z);return id;
    }
    for (const {x,z,x1,z1} of leaves) {
      const ring:number[]=[];
      for(let j=z;j<z1;j++)if(cols.get(x)!.has(j))ring.push(vertex(x,j));
      for(let i=x;i<x1;i++)if(rows.get(z1)!.has(i))ring.push(vertex(i,z1));
      for(let j=z1;j>z;j--)if(cols.get(x1)!.has(j))ring.push(vertex(x1,j));
      for(let i=x1;i>x;i--)if(rows.get(z)!.has(i))ring.push(vertex(i,z));
      if(ring.length===4){
        indices.push(ring[0],ring[1],ring[3],ring[1],ring[2],ring[3]);
      }else{
        const mid=vertex((x+x1)/2,(z+z1)/2);
        for(let i=0;i<ring.length;i++)indices.push(mid,ring[i],ring[(i+1)%ring.length]);
      }
    }
    const g=new BufferGeometry();g.setIndex(indices);
    g.setAttribute('position',new Float32BufferAttribute(positions,3));
    g.setAttribute('normal',new Float32BufferAttribute(normals,3));
    g.setAttribute('uv',new Float32BufferAttribute(uvs,2));g.computeBoundingSphere();g.computeBoundingBox();return g;
  });
}


export function buildCoastalTerrain(layout:WorldLayout) {
  return buildTerrainTiles(layout,520,660,400,400,-8,0).map(tile=>refineBankTile(tile,layout));
}
