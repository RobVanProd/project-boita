import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { stationCover, ROOTED_VERGE } from '../world/station-groundcover';
import { vergeSupportSampler } from '../world/verge-deposits';
import { grassCanGrow, vergeGrowth } from './grass';

// A short runner with five alternate leaves from the existing Grass Medium 02 scan.
// Its 22 triangles keep the intermediate band much cheaper than the folded near blades.
export function runnerGeometry() {
  const positions:number[]=[],uv:number[]=[],bend:number[]=[],indices:number[]=[];
  const vertex=(x:number,y:number,z:number,u:number,v:number,wind:number)=>{
    positions.push(x,y,z);uv.push(u/1024,v/1024);bend.push(wind);return bend.length-1;
  };
  const length=.156;
  vertex(0,0,-.002,372,705,0);vertex(0,0,.002,386,705,0);
  vertex(length,.001,-.002,378,629,0);vertex(length,.001,.002,390,629,0);
  indices.push(0,2,1,2,3,1);
  for(let i=0;i<5;i++){
    const x=.012+i*.031, z=0, side=i%2?1:-1;
    const angle=side*(.76+.16*i), dx=Math.cos(angle), dz=Math.sin(angle);
    const reach=.064+.013*(i%3), w=.0056, h=.015+.006*(i%3);
    const midX=x+dx*reach*.54,midZ=z+dz*reach*.54;
    const root=vertex(x,.001,z,387,717,0);
    vertex(midX-dz*w,h,midZ+dx*w,378,545,.047);
    vertex(midX+.003,h+.003,midZ,388,545,.047);
    vertex(midX+dz*w,h,midZ-dx*w,398,545,.047);
    vertex(x+dx*reach,.009,z+dz*reach,406,375,.095);
    indices.push(root,root+1,root+2,root,root+2,root+3,root+1,root+4,root+2,root+2,root+4,root+3);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('bend',new Float32BufferAttribute(bend,1));g.setIndex(indices);g.computeVertexNormals();return g;
}

export function stationSurroundings(layout:WorldLayout,supports:BufferGeometry[]) {
  const fromZ=-36,toZ=-7,width=4.6;
  const ground=vergeSupportSampler(layout,supports,width+.4,fromZ-.4,toZ+.4);
  const rng=seededRandom(layout.seed+21593);
  const strips=new Map<number,{x:number;z:number;angle:number;scale:number}[]>();
  // Random ordering within each strip lets projected-width thinning retain a spatially
  // representative subset. Runners stop at the established sward and at the paved edge.
  for(let i=0;i<11500;i++){
    const z=fromZ+rng()*(toZ-fromZ),d=.045+rng()*width;
    const x=layout.roadX(z)+ROOTED_VERGE.sidewalk+d;
    const core=stationCover(layout,x,z);
    const border=smoothstep(fromZ,fromZ+3,z)*(1-smoothstep(toZ-3,toZ,z))
      *smoothstep(.04,.24,d)*(1-smoothstep(width-1,width,d));
    const habitat=smoothstep(.28,.72,vergeGrowth(x,z));
    const colony=smoothstep(-.48,.58,Math.sin(z*1.37+d*2.3+.8*Math.sin(z*.49))*Math.cos(d*3.5-z*.51));
    const probability=border*(1-core.extent)*(.12+.87*habitat)*(.18+.82*colony);
    if(rng()>probability || !grassCanGrow(layout,x,z) || !Number.isFinite(ground(x,z)))continue;
    const key=Math.floor((z-fromZ)/8);
    if(!strips.has(key))strips.set(key,[]);
    strips.get(key)!.push({x,z,angle:rng()*Math.PI*2,scale:(.57+habitat*.54)*(.74+rng()*.69)});
  }
  return {geometry:runnerGeometry(),strips,ground};
}
