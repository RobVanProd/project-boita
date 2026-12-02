/** Measure the moulded deck above the actual moving, triangulated water surface. */
import { Mesh,Raycaster,Vector3 } from 'three';
import { writeFile } from 'node:fs/promises';
import { createWater } from '../../src/water';
import { launchLines,launchShell } from '../../src/water/launch-shell';
import { sampleWaveHeight } from '../../src/water/waves';
import { layout } from '../../src/world/layout';
import { WEATHER } from '../../src/atmosphere/environment';
import type { Weather } from '../../src/core/types';

const sea=createWater(layout), boat=sea.launch, {interior}=launchShell();
const geometry=(sea.group.getObjectByName('Continuous analytic coastal surface') as Mesh).geometry;
const pos=geometry.getAttribute('position');
const xs:number[]=[],zs:number[]=[];
for(let i=0;i<pos.count&&pos.getZ(i)===pos.getZ(0);i++)xs.push(pos.getX(i));
for(let i=0;i<pos.count;i+=xs.length)zs.push(pos.getZ(i));
const grid=new Float64Array(pos.count);
const hitStamps=new Uint32Array(pos.count);
let stamp=0;
function cell(grid:number[],q:number) {
  let lo=0,hi=grid.length-1;
  while(hi-lo>1){const j=(lo+hi)>>>1;if(q<grid[j])hi=j;else lo=j;}
  return lo;
}
function wave(x:number,z:number,t:number,w:number) {
  const i=cell(xs,x),j=cell(zs,z),u=(x-xs[i])/(xs[i+1]-xs[i]),v=(z-zs[j])/(zs[j+1]-zs[j]);
  const vertex=(a:number,b:number)=>{
    const k=b*xs.length+a;
    if(hitStamps[k]!==stamp){grid[k]=sampleWaveHeight(xs[a],zs[b],t,w);hitStamps[k]=stamp;}
    return grid[k];
  };
  if(u+v<=1)return (1-u-v)*vertex(i,j)+u*vertex(i+1,j)+v*vertex(i,j+1);
  return (u+v-1)*vertex(i+1,j+1)+(1-v)*vertex(i+1,j)+(1-u)*vertex(i,j+1);
}
const liner=new Mesh(interior),ray=new Raycaster(),origin=new Vector3(),down=new Vector3(0,-1,0);
const points:Vector3[]=[];
for(let i=0;i<58;i++){
  const z=-2.75+i*.1,j=launchLines.z.findIndex(k=>k>=z),u=(z-launchLines.z[j-1])/(launchLines.z[j]-launchLines.z[j-1]);
  const w=launchLines.halfBeam[j-1]+(launchLines.halfBeam[j]-launchLines.halfBeam[j-1])*u;
  for(let k=0;k<23;k++){
    ray.set(origin.set(w*(2*(k+.5)/23-1),3.5,z),down);
    const hit=ray.intersectObject(liner,false)[0];if(!hit)throw Error('Missing cockpit liner');points.push(hit.point);
  }
}
const world=new Vector3(),out=[];
for(const [weather,state] of Object.entries(WEATHER)){
  const wind=state.wind,period=2*Math.PI/.092;
  const frames=[...Array.from({length:Math.ceil(period*4)+1},(_,i)=>42+i/4)];
  if(weather==='noon')for(let f=0;f<=360;f++)frames.push(42+f/60);
  let minimum=Infinity,immersed=0,minPose=0;const sunDirection=new Vector3(...state.sun);
  for(const t of [...new Set(frames)].sort((a,b)=>a-b)){
    sea.update({time:t,delta:0,weather:weather as Weather,wetness:state.wetness,wind,sunDirection});boat.updateWorldMatrix(true,false);stamp++;
    for(const p of points){
      world.copy(p).applyMatrix4(boat.matrixWorld);
      const clearance=world.y-wave(world.x,world.z,t,wind);
      if(clearance<=0)immersed++;
      if(clearance<minimum){minimum=clearance;minPose=t;}
    }
  }
  out.push({weather,wind,curvePoses:new Set(frames).size,pointsPerPose:points.length,minimumClearanceMetres:minimum,timeOfMinimum:minPose,immersed});
}
const report={timeRange:'One complete path starting at t=42, sampled at 4 Hz including the next enclosing quarter second. Noon also includes every 1/60 s in the registered six-second clip.',probe:'58 sections by 23 samples on moulded liner, tested in world space against the triangles of the displaced ocean grid.',out};
console.log(JSON.stringify(out));await writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
if(out.some(r=>r.immersed))process.exitCode=1;
