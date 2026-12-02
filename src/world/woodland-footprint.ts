import { Box3, InstancedMesh, Matrix4, type Object3D, Vector3 } from 'three';
import type { WorldLayout } from '../core/types';
import { footpathDistance } from './footpath';
import { smoothstep } from '../core/random';

// In metres, covering the existing surveyed groves and the two roadside turnarounds.
export const WOODLAND = { x:-272, z:-256, width:384, height:800, spacing:1 };

export function woodlandFootprint(plants: Object3D) {
  const {x,z,width,height,spacing} = WOODLAND;
  const cover = new Uint8Array(width*height);
  const matrix = new Matrix4(), box = new Box3(), point = new Vector3(), size = new Vector3();
  plants.updateWorldMatrix(true,true);
  plants.traverse(part=>{
    if (!(part instanceof InstancedMesh) || part.name !== 'Coastal live oak: leaves') return;
    const g=part.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    for (let i=0;i<part.count;i++) {
      part.getMatrixAt(i,matrix);matrix.premultiply(part.matrixWorld);
      box.copy(g.boundingBox!).applyMatrix4(matrix);box.getCenter(point);box.getSize(size);
      // The litter bed reaches toward the dripline. Keep a soft perimeter where
      // leaves disperse into turf; neighbouring beds overlap without double-counting.
      const rx=Math.max(1,size.x*.49),rz=Math.max(1,size.z*.49);
      const left=Math.max(0,Math.floor((point.x-rx-x)/spacing)),right=Math.min(width-1,Math.ceil((point.x+rx-x)/spacing));
      const top=Math.max(0,Math.floor((point.z-rz-z)/spacing)),bottom=Math.min(height-1,Math.ceil((point.z+rz-z)/spacing));
      for(let j=top;j<=bottom;j++)for(let k=left;k<=right;k++) {
        const u=(x+(k+.5)*spacing-point.x)/rx, v=(z+(j+.5)*spacing-point.z)/rz;
        const weight=1-smoothstep(.20,1,Math.hypot(u,v));
        cover[j*width+k]=Math.max(cover[j*width+k],Math.round(255*weight));
      }
    }
  });
  return cover;
}


/** Linear channel weights, sampled identically by the terrain, roots and diffuse bake. */
export function bankDeposits(layout: WorldLayout, plants: Object3D) {
  const crowns=woodlandFootprint(plants);
  const weights=new Uint8Array(crowns.length*2);
  for(let j=0;j<WOODLAND.height;j++) {
    const z=WOODLAND.z+j+.5,road=layout.roadX(z),shore=layout.shoreX(z);
    for(let k=0;k<WOODLAND.width;k++) {
      const x=WOODLAND.x+k+.5,idx=j*WOODLAND.width+k,inland=shore-x;
      if(inland<5 || (inland>74 && crowns[idx]===0))continue;
      const free=smoothstep(7.8,14,Math.abs(x-road))*smoothstep(.6,1.8,footpathDistance(x,z));
      const soil=Math.sin(x*.16+Math.sin(z*.10))*Math.cos(z*.21-x*.035)*.45
        +Math.sin(z*.042+x*.1)*.30+Math.sin(x*.43+z*.19)*.19;
      const litter=smoothstep(.035,.94,crowns[idx]/255+soil*.12)*free;
      const bank=smoothstep(6,15,inland)*(1-smoothstep(37,70,inland))*free
        *(1-litter)*smoothstep(-.55,.5,soil);
      weights[2*idx]=Math.round(255*litter);
      weights[2*idx+1]=Math.round(255*bank);
    }
  }
  return weights;
}

export function bankWeightAt(weights:Uint8Array,x:number,z:number,channel:0|1) {
  const u=x-WOODLAND.x-.5,v=z-WOODLAND.z-.5,ix=Math.floor(u),iz=Math.floor(v);
  if(ix<0 || iz<0 || ix+1>=WOODLAND.width || iz+1>=WOODLAND.height)return 0;
  const fx=u-ix,fz=v-iz;
  const at=(i:number,j:number)=>weights[2*(j*WOODLAND.width+i)+channel]/255;
  return (at(ix,iz)*(1-fx)+at(ix+1,iz)*fx)*(1-fz)
    +(at(ix,iz+1)*(1-fx)+at(ix+1,iz+1)*fx)*fz;
}
