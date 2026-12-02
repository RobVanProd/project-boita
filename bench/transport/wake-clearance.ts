/** Compare foam triangle interiors with the shipping ocean triangles, in world metres. */
import { Mesh, Vector3 } from 'three';
import { createWater } from '../../src/water';
import { sampleWaveHeight } from '../../src/water/waves';
import { layout } from '../../src/world/layout';
import { writeFile } from 'node:fs/promises';
const water=createWater(layout);
if(!water.group.getObjectByName('World-space wake 0')) throw Error('This historical mesh-clearance test measures the 976ff3a ribbon wake. Use its worktree to reproduce it.');
const grid=(water.group.getObjectByName('Continuous analytic coastal surface') as Mesh).geometry.getAttribute('position');
let stride=1;
while(grid.getZ(stride)===grid.getZ(0))stride++;
const xs=Array.from({length:stride},(_,i)=>grid.getX(i)),zs=Array.from({length:grid.count/stride},(_,i)=>grid.getZ(i*stride));
function cell(axis:number[],coordinate:number){
  let lo=0,hi=axis.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(axis[mid]>coordinate)hi=mid;else lo=mid;}return lo;
}
const rows=[];
for(const time of [39,40,41,42,43,44,45]) {
 const wind=1;water.update({time,delta:1/60,weather:'noon',wetness:0,wind,sunDirection:new Vector3(0,1,0)});
 const heights=new Map<number,number>();
 const height=(x:number,z:number)=>{
  const key=z*stride+x;
  if(!heights.has(key))heights.set(key,sampleWaveHeight(xs[x],zs[z],time,wind));
  return heights.get(key)!;
 };
 const surface=(x:number,z:number)=>{
  const i=cell(xs,x),j=cell(zs,z),u=(x-xs[i])/(xs[i+1]-xs[i]),v=(z-zs[j])/(zs[j+1]-zs[j]);
  return u+v<1?height(i,j)*(1-u-v)+height(i+1,j)*u+height(i,j+1)*v:
  height(i+1,j+1)*(u+v-1)+height(i+1,j)*(1-v)+height(i,j+1)*(1-u);
 };
 for(const part of [-1,0,1]){
  const geo=(water.group.getObjectByName('World-space wake '+part) as Mesh).geometry,p=geo.getAttribute('position'),idx=geo.getIndex()!;
  let total=0,immersed=0,min=1;
  for(let k=0;k<idx.count;k+=3){
    const a=idx.getX(k),b=idx.getX(k+1),c=idx.getX(k+2);
    for(let u=1;u<5;u++)for(let v=1;u+v<6;v++){
      const x=(p.getX(a)*(6-u-v)+p.getX(b)*u+p.getX(c)*v)/6;
      const y=(p.getY(a)*(6-u-v)+p.getY(b)*u+p.getY(c)*v)/6;
      const z=(p.getZ(a)*(6-u-v)+p.getZ(b)*u+p.getZ(c)*v)/6;
      const gap=y-surface(x,z);min=Math.min(min,gap);if(gap<0)immersed++;total++;
    }
  }
  rows.push({time,part,total,immersed,min});
 }
}
await writeFile(process.argv[2],JSON.stringify(rows,null,2));
console.log({total:rows.reduce((s,r)=>s+r.total,0),immersed:rows.reduce((s,r)=>s+r.immersed,0),min:Math.min(...rows.map(r=>r.min))});
water.dispose?.();
