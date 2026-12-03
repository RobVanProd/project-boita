import type { BufferGeometry } from 'three';

// Index the rendered terrain triangles once. A centimetre-scale root must touch
// the tessellated ground, which can differ from the analytic grade between vertices.
export function bankGround(tiles:BufferGeometry[], bounds:{left:number;right:number;near:number;far:number},scalar?:string) {
  const cell=2, nx=Math.ceil((bounds.right-bounds.left)/cell),nz=Math.ceil((bounds.far-bounds.near)/cell);
  const cells=new Map<number,number[]>();
  for(const g of tiles) {
    const p=g.getAttribute('position'),idx=g.getIndex();
    if(!idx)continue;
    const values=scalar?g.getAttribute(scalar):undefined;
    if(scalar && !values)throw Error('Missing ground scalar '+scalar);
    const value=(i:number)=>values?values.getX(i):p.getY(i);
    for(let i=0;i<idx.count;i+=3) {
      const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
      const ax=p.getX(a),az=p.getZ(a),bx=p.getX(b),bz=p.getZ(b),cx=p.getX(c),cz=p.getZ(c);
      const x0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-bounds.left)/cell));
      const x1=Math.min(nx-1,Math.floor((Math.max(ax,bx,cx)-bounds.left)/cell));
      const z0=Math.max(0,Math.floor((Math.min(az,bz,cz)-bounds.near)/cell));
      const z1=Math.min(nz-1,Math.floor((Math.max(az,bz,cz)-bounds.near)/cell));
      const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);
      if(x0>x1 || z0>z1 || Math.abs(det)<1e-8)continue;
      const ay=value(a);
      const tri=[ax,ay,az,bx-ax,value(b)-ay,bz-az,cx-ax,value(c)-ay,cz-az,1/det];
      for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++) {
        const id=j*nx+k;
        if(!cells.has(id))cells.set(id,[]);
        cells.get(id)!.push(...tri);
      }
    }
  }
  return (x:number,z:number)=>{
    if(x<bounds.left || x>=bounds.right || z<bounds.near || z>=bounds.far)return NaN;
    const id=Math.floor((z-bounds.near)/cell)*nx+Math.floor((x-bounds.left)/cell);
    const tris=cells.get(id);
    if(tris)for(let i=0;i<tris.length;i+=10){
      const dx=x-tris[i],dz=z-tris[i+2];
      const u=(dx*tris[i+8]-dz*tris[i+6])*tris[i+9],v=(tris[i+3]*dz-tris[i+5]*dx)*tris[i+9];
      if(u>=-1e-6 && v>=-1e-6 && u+v<1.000001)return tris[i+1]+u*tris[i+4]+v*tris[i+7];
    }
    return NaN;
  };
}
