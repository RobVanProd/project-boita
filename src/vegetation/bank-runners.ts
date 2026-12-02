import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { bankWeightAt } from '../world/woodland-footprint';
import { grassCanGrow, vergeGrowth, type GrassPlacement } from './grass';

/** Low colonies occupy open bank between the mown strip and the high dune grass.
 * Runners sprout at neighbouring nodes along the same stem. Soil and deep crown
 * shade interrupt the run, preserving bare ground between colonies. */
export function bankRunners(layout:WorldLayout,deposits:Uint8Array,ground:(x:number,z:number)=>number) {
  const cells=new Map<number,GrassPlacement[]>(),rng=seededRandom(layout.seed+71641);
  for(let i=0;i<9600;i++) {
    const z=-158+316*rng(),road=layout.roadX(z),shore=layout.shoreX(z);
    const x=road+8+rng()*(shore-road-13);
    const grass=vergeGrowth(x,z),shade=bankWeightAt(deposits,x,z,0),exposure=bankWeightAt(deposits,x,z,1);
    const habitat=smoothstep(.20,.78,grass)*(1-.75*shade)*(1-.58*exposure);
    if(rng()>habitat || !grassCanGrow(layout,x,z))continue;
    const direction=rng()*Math.PI*2, reach=.24+rng()*.92;
    const radius=.13+rng()*.48, sprigs=4+Math.floor(rng()*12);
    for(let j=0;j<sprigs;j++){
      const along=(rng()-.5)*2*reach,across=(rng()-.5)*2*radius;
      const px=x+along*Math.cos(direction)-across*Math.sin(direction);
      const pz=z+along*Math.sin(direction)+across*Math.cos(direction);
      if(!grassCanGrow(layout,px,pz) || !Number.isFinite(ground(px,pz)))continue;
      const id=Math.floor((pz+174)/32)*8+Math.floor((px+64)/32);
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id)!.push({x:px,z:pz,angle:direction+(rng()-.5)*3.5,
        scale:(1.05+habitat*1.2)*(.70+rng()*.72)});
    }
  }
  return cells;
}
