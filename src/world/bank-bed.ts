import understoreyHeight from '../../assets/bank-understorey-height.json';
import { BufferGeometry,Float32BufferAttribute,InstancedMesh,Matrix4,Object3D,Vector3 } from 'three';
import { smoothstep } from '../core/random';
import type { WorldLayout } from '../core/types';
import { footpathDistance } from './footpath';

export const BANK_BED = { west: -33, east: 11, south: -54, north: 8 } as const;

// The trial follows the bank between the foot-worn shortcut, flat road berm and strand.
export function bedWeight(layout:WorldLayout, x:number, z:number) {
  if (x<=BANK_BED.west || x>=BANK_BED.east || z<=BANK_BED.south || z>=BANK_BED.north) return 0;
  return smoothstep(-54,-44,z) * (1-smoothstep(-2,8,z))
    * smoothstep(-33,-28,x) * (1-smoothstep(5,11,x))
    * smoothstep(7.8,10.8,x-layout.roadX(z)) * smoothstep(8,13,layout.shoreX(z)-x)
    * smoothstep(.85,2.4,footpathDistance(x,z));
}

// Overlapping low stools grow from a jittered lattice; their occupied area also selects where
// a runner can take root. Wind-aligned forms broaden across the bank and feather at their edges.
function cellRandom(i:number, j:number, stream:number) {
  let n = Math.imul(i,374761393) ^ Math.imul(j,668265263) ^ Math.imul(stream,2246822519);
  n = Math.imul(n ^ (n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}

export function tussockCover(x:number,z:number) {
  // The change of basis aligns the longer forms obliquely to the strand.
  const u=(x*.8+z*.6)/1.85, v=(-x*.6+z*.8)/.98;
  const ix=Math.floor(u), iz=Math.floor(v);
  let cover=0;
  for (let j=iz-1;j<=iz+1;j++) for(let i=ix-1;i<=ix+1;i++) {
    const du=u-i-.15-.70*cellRandom(i,j,1), dv=v-j-.15-.70*cellRandom(i,j,2);
    const radius=.44+.42*cellRandom(i,j,3);
    const radial=Math.max(0,1-(du*du+dv*dv)/(radius*radius));
    cover=Math.max(cover,radial*radial*(.60+.40*cellRandom(i,j,4)));
  }
  return cover;
}

// Area averages of the existing CC0 brown_mud_leaves_01 displacement scan (12x12, linear).
// The fine signal wraps with the material's 1.30 metre repeat; the bounded amplitude is a trial setting.
const scan = understoreyHeight.cells;
function reliefSample(x:number,z:number) {
  const u=(x+.74*Math.sin(.091*z+.041*x))*12/1.3-.5;
  const v=-(z+.74*Math.sin(.118*x-.054*z))*12/1.3-.5;
  const i=Math.floor(u),j=Math.floor(v),fx=u-i,fz=v-j;
  const at=(a:number,b:number)=>scan[((b%12+12)%12)*12+(a%12+12)%12];
  return ((at(i,j)*(1-fx)+at(i+1,j)*fx)*(1-fz)+(at(i,j+1)*(1-fx)+at(i+1,j+1)*fx)*fz-71)*.0015;
}

export function bankBedHeight(layout:WorldLayout,x:number,z:number) {
  const w=bedWeight(layout,x,z);
  return w===0?0:w*(.084*tussockCover(x,z)+reliefSample(x,z));
}

// Split the actual terrain triangles. Every new vertex interpolates the original face before
// displacement, so a protected footpath, road or shoreline retains its exact supporting plane.
export function refineBankTile(original:BufferGeometry,layout:WorldLayout) {
  const bounds=original.boundingBox!;
  if(bounds.max.x<BANK_BED.west || bounds.min.x>BANK_BED.east ||
    bounds.max.z<BANK_BED.south || bounds.min.z>BANK_BED.north)return original;
  const positions=Array.from(original.getAttribute('position').array);
  const normals=Array.from(original.getAttribute('normal').array);
  const uvs=Array.from(original.getAttribute('uv').array);
  const indices:number[]=[], midpoints=new Map<string,number>();
  function splitEdge(a:number,b:number){
    const key=a<b?a+','+b:b+','+a;
    const known=midpoints.get(key);if(known!==undefined)return known;
    const ax=positions[3*a],az=positions[3*a+2],bx=positions[3*b],bz=positions[3*b+2];
    const x=(ax+bx)*.5,z=(az+bz)*.5,d=Math.hypot(ax-bx,az-bz);
    let id=-1;
    if(d>.36 && x+d*.5>BANK_BED.west && x-d*.5<BANK_BED.east &&
      z+d*.5>BANK_BED.south && z-d*.5<BANK_BED.north &&
      (d>1.25 || bedWeight(layout,x,z)>.001 || bedWeight(layout,ax,az)>.001 || bedWeight(layout,bx,bz)>.001)){
      id=positions.length/3;
      for(let k=0;k<3;k++){
        positions.push((positions[3*a+k]+positions[3*b+k])*.5);
        normals.push((normals[3*a+k]+normals[3*b+k])*.5);
      }
      uvs.push(x,z);
    }
    midpoints.set(key,id);return id;
  }
  function refine(a:number,b:number,c:number,level:number) {
    if(level>=7){indices.push(a,b,c);return;}
    const ab=splitEdge(a,b),bc=splitEdge(b,c),ca=splitEdge(c,a);
    if(ab>=0 && bc>=0 && ca>=0){
      refine(a,ab,ca,level+1);refine(ab,b,bc,level+1);refine(ca,bc,c,level+1);refine(ab,bc,ca,level+1);
      return;
    }
    if(ab>=0 && bc>=0){refine(ab,b,bc,level+1);refine(a,ab,c,level+1);refine(ab,bc,c,level+1);return;}
    if(bc>=0 && ca>=0){refine(bc,c,ca,level+1);refine(b,bc,a,level+1);refine(bc,ca,a,level+1);return;}
    if(ca>=0 && ab>=0){refine(ca,a,ab,level+1);refine(c,ca,b,level+1);refine(ca,ab,b,level+1);return;}
    if(ab>=0){refine(a,ab,c,level+1);refine(ab,b,c,level+1);return;}
    if(bc>=0){refine(a,b,bc,level+1);refine(a,bc,c,level+1);return;}
    if(ca>=0){refine(a,b,ca,level+1);refine(ca,b,c,level+1);return;}
    indices.push(a,b,c);
  }
  const source=original.getIndex()!;
  for(let i=0;i<source.count;i+=3)refine(source.getX(i),source.getX(i+1),source.getX(i+2),0);
  for(let i=0;i<positions.length;i+=3) {
    const x=positions[i],z=positions[i+2];
    if (bedWeight(layout,x,z)===0)continue;
    positions[i+1]+=bankBedHeight(layout,x,z);
    const step=.09;
    const nx=normals[i]-normals[i+1]*(bankBedHeight(layout,x+step,z)-bankBedHeight(layout,x-step,z))/(2*step);
    const nz=normals[i+2]-normals[i+1]*(bankBedHeight(layout,x,z+step)-bankBedHeight(layout,x,z-step))/(2*step);
    const length=Math.hypot(nx,normals[i+1],nz);
    normals[i]=nx/length;normals[i+1]/=length;normals[i+2]=nz/length;
  }
  const geometry=new BufferGeometry();geometry.setIndex(indices);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  geometry.computeBoundingSphere();geometry.computeBoundingBox();return geometry;
}


// Stamp the actual planted stolons into a small temporary field. Its bilinear
// samples become terrain vertex attributes, including the transition to bare soil.
// This field is built once, before instance batching, and uses no GPU sampler.
export function setBankStolonCover(layout:WorldLayout,tiles:BufferGeometry[],vegetation:Object3D) {
  const spacing=.125;
  const nx=1+Math.ceil((BANK_BED.east-BANK_BED.west)/spacing),nz=1+Math.ceil((BANK_BED.north-BANK_BED.south)/spacing);
  const field=new Float32Array(nx*nz),matrix=new Matrix4(),mid=new Vector3();
  vegetation.traverse(mesh=>{
    if(!(mesh instanceof InstancedMesh) || !mesh.name.startsWith('Bank grass runners '))return;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);mid.set(.078,0,0).applyMatrix4(matrix);
      if(bedWeight(layout,mid.x,mid.z)===0)continue;
      const u=(mid.x-BANK_BED.west)/spacing,v=(mid.z-BANK_BED.south)/spacing;
      const reach=.42/spacing;
      for(let j=Math.max(0,Math.ceil(v-reach));j<=Math.min(nz-1,v+reach);j++){
        for(let k=Math.max(0,Math.ceil(u-reach));k<=Math.min(nx-1,u+reach);k++){
          const d=((j-v)**2+(k-u)**2)/(reach*reach);
          if(d<1)field[j*nx+k]+=(1-d)**2;
        }
      }
    }
  });
  const at=(i:number,j:number)=>field[j*nx+i];
  for(const geometry of tiles){
    const p=geometry.getAttribute('position');
    if(!geometry.hasAttribute('bankStolonCover')){
      geometry.setAttribute('bankStolonCover',new Float32BufferAttribute(new Float32Array(p.count),1));
    }
    const cover=geometry.getAttribute('bankStolonCover');
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),w=bedWeight(layout,x,z);
      if(w===0)continue;
      const u=(x-BANK_BED.west)/spacing,v=(z-BANK_BED.south)/spacing;
      const k=Math.floor(u),j=Math.floor(v),fx=u-k,fz=v-j;
      const weight=(at(k,j)*(1-fx)+at(k+1,j)*fx)*(1-fz)+(at(k,j+1)*(1-fx)+at(k+1,j+1)*fx)*fz;
      cover.setX(i,w*smoothstep(.32,3.8,weight));
    }
    cover.needsUpdate=true;
  }
}
