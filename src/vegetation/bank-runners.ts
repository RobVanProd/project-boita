import { BANK_BED, bedWeight, tussockCover } from '../world/bank-bed';
import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { bankWeightAt, workshopFloorWeight, WORKSHOP_FLOOR } from '../world/woodland-footprint';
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
  // Interlacing stolons are concentrated on occupied hummocks and interrupted by
  // tracks and bare interspaces. Each child starts an internode from its parent.
  const spread=seededRandom(layout.seed+5731);
  const spacing=.47;
  for(let z=BANK_BED.south;z<BANK_BED.north;z+=spacing)for(let x=BANK_BED.west;x<BANK_BED.east;x+=spacing) {
    let px=x+spacing*spread(),pz=z+spacing*spread();
    const origin=bedWeight(layout,px,pz),cover=tussockCover(px,pz);
    if(spread()>origin*(.075+.91*cover) || !grassCanGrow(layout,px,pz))continue;
    let direction=spread()*Math.PI*2;
    const nodes=3+Math.floor(cover*7+spread()*3);
    for(let node=0;node<nodes;node++) {
      if(!grassCanGrow(layout,px,pz) || bedWeight(layout,px,pz)<.025)break;
      const scale=1.30+spread()*.83;
      const id=Math.floor((pz+174)/32)*8+Math.floor((px+64)/32);
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id)!.push({x:px,z:pz,angle:direction,scale});
      px+=Math.cos(direction)*.156*scale;
      pz-=Math.sin(direction)*.156*scale;
      direction+=(spread()-.5)*1.34;
    }
  }
  return cells;
}

/** Use the photographed floor's establishment field to put actual leaves over the living sward. */
export function workshopRunners(layout: WorldLayout, deposits: Uint8Array) {
  const random=seededRandom(layout.seed+74165), cells=new Map<string, GrassPlacement[]>();
  const {west,east,south,north}=WORKSHOP_FLOOR, spacing=.67;
  for(let z=south;z<north;z+=spacing)for(let x=west;x<east;x+=spacing){
    let px=x+spacing*random(),pz=z+spacing*random();
    if(workshopFloorWeight(layout,px,pz)<.045)continue;
    const floor=bankWeightAt(deposits,px,pz,2),cover=bankWeightAt(deposits,px,pz,3);
    if(random()>floor*cover*.31 || cover<.25)continue;
    let angle=random()*Math.PI*2;
    const nodes=2+Math.floor(random()*3+cover*2);
    for(let i=0;i<nodes;i++){
      if(!grassCanGrow(layout,px,pz) || workshopFloorWeight(layout,px,pz)<.045)break;
      const scale=.88+cover*.47+random()*.30;
      const key=Math.floor(px/36)+','+Math.floor(pz/36);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key)!.push({x:px,z:pz,scale,angle});
      px+=Math.cos(angle)*.156*scale;
      pz-=Math.sin(angle)*.156*scale;
      angle+=(random()-.5)*1.48;
    }
  }
  return cells;
}
