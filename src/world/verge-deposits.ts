import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom } from '../core/random';
import { materialTexture } from '../materials/textures';
import { VERGE_OAK } from './layout';

const START = -26.8, END = -16.8;
const WALK_EDGE = 6.21;
type Substrate = 'turf' | 'slab';
type Point = [number, number];
type Triangle = [number, number, number, number, number, number, number, number, number];

/** Sample the actual triangulation, including the concrete joint recesses and the graded bank. */
export function vergeSupportSampler(layout: WorldLayout, substrates: BufferGeometry[], width = .8, fromZ = START, toZ = END) {
  const minX = Math.min(layout.roadX(fromZ), layout.roadX(toZ)) + WALK_EDGE - .8;
  const maxX = Math.max(layout.roadX(fromZ), layout.roadX(toZ)) + WALK_EDGE + width;
  const faces: Triangle[] = [];
  for (const g of substrates) {
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox!;
    if (b.max.x < minX || b.min.x > maxX || b.max.z < fromZ || b.min.z > toZ) continue;
    const p = g.getAttribute('position'), index = g.index;
    const count = index?.count ?? p.count;
    for (let i = 0; i < count; i += 3) {
      const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
      const x = p.getX(a), z = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), cx = p.getX(c), cz = p.getZ(c);
      if (Math.max(x,bx,cx) < minX || Math.min(x,bx,cx) > maxX || Math.max(z,bz,cz) < fromZ || Math.min(z,bz,cz) > toZ) continue;
      if (Math.abs((bx-x)*(cz-z)-(bz-z)*(cx-x)) < 1e-9) continue;
      faces.push([x,p.getY(a),z,bx,p.getY(b),bz,cx,p.getY(c),cz]);
    }
  }
  return (x: number, z: number) => {
    let top = -Infinity;
    for (const [ax,ay,az,bx,by,bz,cx,cy,cz] of faces) {
      const det = (bx-ax)*(cz-az)-(bz-az)*(cx-ax);
      const u = ((x-ax)*(cz-az)-(z-az)*(cx-ax))/det, v = ((bx-ax)*(z-az)-(bz-az)*(x-ax))/det;
      if (u >= -1e-6 && v >= -1e-6 && u+v <= 1.000001) top = Math.max(top, ay + (by-ay)*u + (cy-ay)*v);
    }
    return top;
  };
}

// Traced outlines in the CC0 Dry Decay Leaves scan, in its 512-pixel preview coordinates.
// Their pigment, cut edge, normal and roughness all follow the same captured leaf.
export const leafOutlines: readonly (readonly Point[])[] = [
  [[160,340],[161,327],[167,320],[179,317],[190,316],[190,322],[187,329],[183,336],[174,340],[166,341]],
  [[251,352],[254,345],[259,342],[264,344],[269,350],[269,359],[265,364],[260,366],[255,363],[251,357]],
  [[245,329],[248,322],[254,318],[266,314],[270,315],[267,322],[263,329],[257,335],[250,337],[247,334]],
  [[185,343],[191,337],[195,327],[204,326],[211,329],[215,337],[213,343],[206,349],[197,350],[189,348]],
];

export function vergeDepositGeometry(layout: WorldLayout, supports: BufferGeometry[], side: Substrate) {
  const top = vergeSupportSampler(layout, supports);
  const rng = seededRandom(layout.seed + (side === 'turf' ? 18071 : 18072));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const land = side === 'turf';
  let leaves = 0, pockets = 0, stems = 0;
  // Discontinuous trapped pockets along the grass lip. The intervening slab stays swept.
  const stations = [-26.21,-25.74,-24.27,-22.98,-22.66,-21.51,-19.64,-18.71,-17.30];
  const reaches = [.39,.20,.72,.54,.19,.68,.33,.46,.29];
  function vertex(x:number,z:number,rise:number,u:number,v:number) {
    pos.push(x,top(x,z)+rise,z);uv.push(u,v);
    return pos.length/3-1;
  }
  function sameSurface(x:number,z:number) {
    const d = x - layout.roadX(z) - WALK_EDGE;
    return z > START && z < END && (land ? d > .001 : d < -.003) && Number.isFinite(top(x,z));
  }
  function triangle(a:number,b:number,c:number) {
    const dx=pos[b*3]-pos[a*3], dz=pos[b*3+2]-pos[a*3+2];
    const ex=pos[c*3]-pos[a*3], ez=pos[c*3+2]-pos[a*3+2];
    if (dx*ez-dz*ex>0) idx.push(a,c,b); else idx.push(a,b,c);
  }
  for (let i=0;i<stations.length;i++) {
    const z=stations[i], strength=reaches[i];
    if (land) {
      const width = .035 + strength*.14, length = strength*(.74+rng()*.36);
      const x = layout.roadX(z)+WALK_EDGE + width*1.2 + .015;
      const ribs = 16, ring:Point[]=[], heights:number[]=[];
      for (let j=0;j<ribs;j++) {
        const angle=2*Math.PI*j/ribs, ripple=.62+.38*rng();
        ring.push([x+width*Math.cos(angle)*ripple,z+length*Math.sin(angle)*ripple]);
        heights.push(.005+rng()*.006);
      }
      if (ring.every(([x,z])=>sameSurface(x,z))) {
        const centre=vertex(x,z,.014+strength*.014,x/2,z/2); const inner:number[]=[],outer:number[]=[];
        for (let j=0;j<ribs;j++) {
          const [xo,zo]=ring[j],xi=x+(xo-x)*.62,zi=z+(zo-z)*.62;
          inner.push(vertex(xi,zi,heights[j],xi/2,zi/2));
          outer.push(vertex(xo,zo,.0008,xo/2,zo/2));
        }
        for(let j=0;j<ribs;j++){const k=(j+1)%ribs;triangle(centre,inner[j],inner[k]);triangle(inner[j],outer[j],outer[k]);triangle(inner[j],outer[k],inner[k]);}
        pockets++;
      }
    }
    // The slab catches individual laminae and torn portions, while the bank traps compacted layers.
    const fromOak=Math.hypot(layout.roadX(z)+WALK_EDGE-layout.roadX(VERGE_OAK.z)-VERGE_OAK.setback,z-VERGE_OAK.z);
    const supply=1/(1+(fromOak/10)**2);
    const count=Math.round(((land?26:19)*strength+3)*supply);
    for (let j=0;j<count;j++) {
      const zz=z+(rng()+rng()-1)*strength*1.4;
      const setback=(land?.08:.042)+(rng()**2)*(land?.46:.37);
      const xx=layout.roadX(zz)+WALK_EDGE+(land?setback:-setback);
      const shape=leafOutlines[Math.floor(rng()*leafOutlines.length)];
      const boundary= rng()<.27 ? shape.slice(0,6) : shape;
      const u=boundary.reduce((n,p)=>n+p[0],0)/boundary.length, v=boundary.reduce((n,p)=>n+p[1],0)/boundary.length;
      const angle=rng()*Math.PI*2, cs=Math.cos(angle),sn=Math.sin(angle), scale=(.76+.42*rng())*2/512;
      const ring=boundary.map(([a,b]):Point=>[xx+((a-u)*cs-(b-v)*sn)*scale,zz+((a-u)*sn+(b-v)*cs)*scale]);
      if(!ring.every(([x,z])=>sameSurface(x,z))) continue;
      const curl=.0015+.005*rng();
      const centre=vertex(xx,zz,.0008+curl,u/512,1-v/512);
      const outer=ring.map(([x,z],k)=>vertex(x,z,.0007+curl*.4*(1+Math.cos(k/boundary.length*Math.PI*2+angle)),boundary[k][0]/512,1-boundary[k][1]/512));
      for(let k=0;k<outer.length;k++)triangle(centre,outer[k],outer[(k+1)%outer.length]);
      leaves++;
    }
    // Detached leaf stalks and dry blade fragments lodge among the laminae.
    for(let j=0;j<Math.round(count*1.7);j++){
      const zz=z+(rng()+rng()-1)*strength;
      const off=(land?1:-1)*(.012+rng()**2*.24);
      const xx=layout.roadX(zz)+WALK_EDGE+off, a=rng()*Math.PI*2;
      const length=.017+rng()**2*.068, width=.0009+.0018*rng(), curve=(rng()-.5)*.012;
      const corners:Point[]=[];
      for(const [t,w] of [[-.5,-.22],[0,-.5],[.5,-.08],[.5,.08],[0,.5],[-.5,.22]]){
        const b=w*width+curve*(1-4*t*t);
        corners.push([xx+length*t*Math.cos(a)-b*Math.sin(a),zz+length*t*Math.sin(a)+b*Math.cos(a)]);
      }
      if(!corners.every(([x,z])=>sameSurface(x,z)))continue;
      const ids=corners.map(([x,z],k)=>vertex(x,z,k===1||k===4?.0025:.0006,(258+k*.17)/512,1-(353+k*.23)/512));
      triangle(ids[0],ids[1],ids[4]);triangle(ids[0],ids[4],ids[5]);
      triangle(ids[1],ids[2],ids[3]);triangle(ids[1],ids[3],ids[4]);
      stems++;
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(idx);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  geometry.userData={leaves,pockets,stems};
  return geometry;
}

export function createVergeDeposit(layout: WorldLayout, supports: BufferGeometry[], side: Substrate) {
  const material = new MeshStandardMaterial({
    map:materialTexture('dry_decay_leaves','diff'), normalMap:materialTexture('dry_decay_leaves','nor_gl'),
    roughnessMap:materialTexture('dry_decay_leaves','rough'), roughness:1, metalness:0,
  });
  material.name = 'deposited-leaf-litter-'+side;
  const mesh = new Mesh(vergeDepositGeometry(layout,supports,side),material);
  mesh.name=material.name;mesh.castShadow=mesh.receiveShadow=true;
  return {mesh,wetness(amount:number){material.color.setScalar(1-amount*.28); material.roughness=1-amount*.32;}};
}
