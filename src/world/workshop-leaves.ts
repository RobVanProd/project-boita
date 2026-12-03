import { BufferGeometry, Float32BufferAttribute, Mesh, type Material } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { bankGround } from './bank-ground';
import { leafOutlines } from './verge-deposits';
import { bankWeightAt, workshopFloorWeight, WORKSHOP_FLOOR } from './woodland-footprint';

export function placeWorkshopLeaves(layout: WorldLayout, terrain: BufferGeometry[], weights: Uint8Array, material: Material) {
  const {west,east,south,north}=WORKSHOP_FLOOR;
  const supports=terrain.filter(tile=>{
    const b=tile.boundingBox!;
    return b.min.x<east && b.max.x>west && b.min.z<north && b.max.z>south;
  });
  const ground=bankGround(supports,{left:west,right:east,near:south,far:north});
  const random=seededRandom(layout.seed+28351);
  const cells=new Map<string,{position:number[];uv:number[];index:number[];leaves:number}>();
  const spacing=.36;
  for(let z=south;z<north;z+=spacing)for(let x=west;x<east;x+=spacing){
    const px=x+random()*spacing,pz=z+random()*spacing;
    const floor=bankWeightAt(weights,px,pz,2),litter=bankWeightAt(weights,px,pz,0);
    if(floor<.12 || random()>floor*smoothstep(.16,.76,litter)*.79)continue;
    const shape=leafOutlines[Math.floor(random()*leafOutlines.length)];
    const s=(.58+random()*.79)*2/512;
    const angle=random()*Math.PI*2,cs=Math.cos(angle),sn=Math.sin(angle);
    const u0=shape.reduce((sum,[u])=>sum+u,0)/shape.length;
    const v0=shape.reduce((sum,[,v])=>sum+v,0)/shape.length;
    const curl=.005+random()*.022;
    const ring=shape.map(([u,v],i)=>{
      const dx=(u-u0)*s,dz=(v-v0)*s;
      const wx=px+dx*cs-dz*sn,wz=pz+dx*sn+dz*cs;
      const lift=.0015+curl*(.5+.5*Math.cos(i/shape.length*Math.PI*2+angle))**2;
      return {x:wx,y:ground(wx,wz)+lift,z:wz,u:u/512,v:1-v/512};
    });
    const y=ground(px,pz);
    if(!Number.isFinite(y) || ring.some(p=>!Number.isFinite(p.y)||workshopFloorWeight(layout,p.x,p.z)<.045))continue;
    const key=Math.floor(px/32)+','+Math.floor(pz/32);
    if(!cells.has(key))cells.set(key,{position:[],uv:[],index:[],leaves:0});
    const cell=cells.get(key)!;
    const centre=cell.position.length/3;
    cell.position.push(px,y+.0025+curl*.36,pz);
    cell.uv.push(u0/512,1-v0/512);
    for(const p of ring){
      cell.position.push(p.x,p.y,p.z);
      cell.uv.push(p.u,p.v);
    }
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length,a=ring[i],b=ring[j];
      const forward=(a.x-px)*(b.z-pz)-(a.z-pz)*(b.x-px)<0;
      cell.index.push(centre,centre+1+(forward?i:j),centre+1+(forward?j:i));
    }
    cell.leaves++;
  }
  return [...cells].map(([key,cell])=>{
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(cell.position,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(cell.uv,2));
    geometry.setIndex(cell.index);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.userData.leaves=cell.leaves;
    const mesh=new Mesh(geometry,material);
    mesh.name='Workshop fallen leaves '+key;
    mesh.receiveShadow=true;
    return mesh;
  });
}
