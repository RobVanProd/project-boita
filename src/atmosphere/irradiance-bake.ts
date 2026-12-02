import { SKY_SUPPORT_WEIGHT, skyHorizonWeight, packTransfer, PROBE_COUNT, PROBE_ORIGIN, PROBE_SPACING, PROBE_TEXELS, texelIndex, TRANSFER_BYTES, TRANSFER_HEADER, transferHeader } from './irradiance-format';
export type Triple = [number,number,number];
const cell=1.25, low:Triple=[-162,-5,-236], dim:Triple=[189,38,387];
const [nx,ny,nz]=dim, cells=nx*ny*nz, columns=nx*nz;
const clamp01=(x:number)=>Math.max(0,Math.min(1,x));
function directions(count:number,upper=false):Triple[] {
  return Array.from({length:count},(_,i)=>{
    const y=upper?(i+.5)/count:1-2*(i+.5)/count, r=Math.sqrt(1-y*y),a=i*2.399963229728653;
    return [r*Math.cos(a),y,r*Math.sin(a)];
  });
}
const skyRays=directions(12,true);
const probeRays=directions(64);
const axes:Triple[]=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const dot=(a:Triple,b:Triple)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const kernel=axes.map(axis=>{
  const values=probeRays.map(ray=>Math.max(0,dot(axis,ray)));
  const total=values.reduce((a,b)=>a+b,0);return values.map(v=>v/total);
});
const skyKernel=kernel.map((weights,face)=>{
  const supported=weights.map((w,i)=>w*skyHorizonWeight(probeRays[i][1]));
  const total=supported.reduce((sum,w)=>sum+w,0);
  if(Math.abs(total-SKY_SUPPORT_WEIGHT[face])>1e-10)throw Error('Ambient cube and sky support quadratures differ');
  return supported.map(w=>w/total);
});
/** Surface-area voxelization with directional projected areas. Each encountered
 * cell has a fractional silhouette, so a leaf card cannot turn into a solid wall. */
export class IrradianceVoxelGrid {
  private readonly area=new Float32Array(cells);
  private readonly normals=new Float32Array(cells*3);
  private readonly projected=new Float32Array(cells*3);
  // Accumulate the oriented area of cutout surfaces in 12 antipodal normal bins.
  // A ray sees the dot product with each bin, including signed component cancellation.
  private readonly cutoutAreas = new Map<number, Float32Array>();
  private readonly colors=new Float32Array(cells*3);
  private readonly floorY=new Float32Array(columns);
  private readonly floorColor=new Float32Array(columns*3);
  private readonly terrainY=new Float32Array(columns);
  private readonly groundCover=new Float32Array(columns);
  private readonly groundPigment=new Float32Array(columns*3);
  private readonly lighting=new Map<number,Float32Array>();
  readonly stats={triangles:0,surfaceSamples:0,occupiedCells:0,secondarySurfaces:0};
  constructor(private readonly sunRays:Triple[],floor:(x:number,z:number)=>{height:number;color:Triple}) {
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
      const column=z*nx+x,p=floor(low[0]+(x+.5)*cell,low[2]+(z+.5)*cell);
      this.terrainY[column]=this.floorY[column]=p.height;this.floorColor.set(p.color,column*3);
    }
  }
  triangle(a:Triple,b:Triple,c:Triple,albedo:Triple,coverage:number,sampledAlbedo?:(x:number,z:number)=>Triple, directionalCutout=false) {
    if(coverage<=.005)return;
    if(!Number.isFinite(albedo[0]+albedo[1]+albedo[2]))throw Error('Non-finite voxel albedo');
    for(let k=0;k<3;k++)if(Math.max(a[k],b[k],c[k])<low[k]||Math.min(a[k],b[k],c[k])>=low[k]+dim[k]*cell)return;
    const ex=b[0]-a[0],ey=b[1]-a[1],ez=b[2]-a[2],fx=c[0]-a[0],fy=c[1]-a[1],fz=c[2]-a[2];
    const ax=ey*fz-ez*fy,ay=ez*fx-ex*fz,az=ex*fy-ey*fx;
    const twice=Math.hypot(ax,ay,az);if(twice<.00003)return;
    const n=Math.max(1,Math.ceil(Math.max(Math.hypot(ex,ey,ez),Math.hypot(fx,fy,fz),Math.hypot(fx-ex,fy-ey,fz-ez))/(cell*.70)));
    // Centroids of an n-by-n subdivision; every triangle contributes its exact area.
    const weight=twice*.5*coverage/(n*n),vx=ax/twice,vy=ay/twice,vz=az/twice;
    const normal=[vx,vy,vz], abs=normal.map(Math.abs);
    const axis=abs.indexOf(Math.max(...abs)), sign=normal[axis]<0?-1:1;
    const bin=axis*4+(normal[(axis+1)%3]*sign<0?2:0)+(normal[(axis+2)%3]*sign<0?1:0);
    const insert=(u:number,v:number)=>{
      const x=Math.floor((a[0]+ex*u+fx*v-low[0])/cell),y=Math.floor((a[1]+ey*u+fy*v-low[1])/cell),z=Math.floor((a[2]+ez*u+fz*v-low[2])/cell);
      if(x<0||x>=nx||y<0||y>=ny||z<0||z>=nz)return;
      const column=x+nx*z, worldY=a[1]+ey*u+fy*v;
      const pigment=sampledAlbedo?.(a[0]+ex*u+fx*v,a[2]+ez*u+fz*v)??albedo;
      if(Math.abs(vy)>.88 && Math.abs(worldY-this.terrainY[column])<.32){
        // Road, forecourt and curb paint lie just above the terrain. Treat
        // their actual area as the column's top surface rather than filling
        // the same metre of clear air above the pavement with an opaque voxel.
        const landArea=weight*Math.abs(vy);
        this.groundCover[column]+=landArea;
        for(let c=0;c<3;c++)this.groundPigment[column*3+c]+=landArea*pigment[c];
        this.floorY[column]=Math.max(this.floorY[column],worldY);this.stats.surfaceSamples++;return;
      }
      const id=x+nx*(y+ny*z),k=id*3;if(this.area[id]===0)this.stats.occupiedCells++;
      this.area[id]+=weight;this.normals[k]+=vx*weight;this.normals[k+1]+=vy*weight;this.normals[k+2]+=vz*weight;
      if(directionalCutout){
        let bins=this.cutoutAreas.get(id);
        if(!bins){bins=new Float32Array(36);this.cutoutAreas.set(id,bins);}
        for(let j=0;j<3;j++)bins[bin*3+j]+=normal[j]*sign*weight;
      }else{
        this.projected[k]+=Math.abs(vx)*weight;this.projected[k+1]+=Math.abs(vy)*weight;this.projected[k+2]+=Math.abs(vz)*weight;
      }
      for(let t=0;t<3;t++)this.colors[k+t]+=pigment[t]*weight;
      this.stats.surfaceSamples++;
    };
    for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){
      insert((i+1/3)/n,(j+1/3)/n);
      if(i+j<n-1)insert((i+2/3)/n,(j+2/3)/n);
    }
    this.stats.triangles++;
  }
  /** Traverse exact voxel boundaries. Ground uses the authored height field.
   * A primary ray accumulates partial first hits; secondary rays need only the escaping fraction. */
  private trace(p:Triple,d:Triple,collect?:Float64Array,skip=-1) {
    let x=Math.floor((p[0]-low[0])/cell),y=Math.floor((p[1]-low[1])/cell),z=Math.floor((p[2]-low[2])/cell);
    const sx=d[0]>=0?1:-1,sy=d[1]>=0?1:-1,sz=d[2]>=0?1:-1;
    const dx=cell/Math.max(1e-12,Math.abs(d[0])),dy=cell/Math.max(1e-12,Math.abs(d[1])),dz=cell/Math.max(1e-12,Math.abs(d[2]));
    let tx=Math.abs((low[0]+(x+(sx>0?1:0))*cell-p[0])/(d[0]||1e-12)),ty=Math.abs((low[1]+(y+(sy>0?1:0))*cell-p[1])/(d[1]||1e-12)),tz=Math.abs((low[2]+(z+(sz>0?1:0))*cell-p[2])/(d[2]||1e-12));
    let t=0,trans=1;
    while(x>=0&&x<nx&&y>=0&&y<ny&&z>=0&&z<nz&&t<60){
      const next=Math.min(tx,ty,tz),id=x+nx*(y+ny*z),k=id*3,column=x+nx*z;
      if(id!==skip&&this.area[id]>.0001){
        const projected=this.projected[k]*Math.abs(d[0])+this.projected[k+1]*Math.abs(d[1])+this.projected[k+2]*Math.abs(d[2]);
        const segment=(next-t)/(cell**3);
        let escape=1-clamp01(projected*segment);
        const bins=this.cutoutAreas.get(id);
        if(bins){
          let leafArea=0;
          for(let i=0;i<bins.length;i+=3)leafArea+=Math.abs(bins[i]*d[0]+bins[i+1]*d[1]+bins[i+2]*d[2]);
          // The area density is the expected count of independent covered sheets
          // along the segment. The probability of no encounter is exp(-count).
          escape*=Math.exp(-leafArea*segment);
        }
        const alpha=1-escape;
        if(collect&&alpha>.001)this.gather(collect,id,x,y,z,d,trans*alpha,false);
        trans*=1-alpha;if(trans<.012)return 0;
      }
      const ground=this.floorY[column];
      if(Math.min(p[1]+d[1]*t,p[1]+d[1]*next)<=ground){
        if(collect)this.gather(collect,column,x,y,z,d,trans,true);
        return 0;
      }
      t=next;
      if(tx<=next){x+=sx;tx+=dx;}if(ty<=next){y+=sy;ty+=dy;}if(tz<=next){z+=sz;tz+=dz;}
    }
    return trans;
  }
  private gather(out:Float64Array,id:number,x:number,y:number,z:number,ray:Triple,weight:number,ground:boolean) {
    const k=id*3,n=this.normals,flip=!ground&&(n[k]*ray[0]+n[k+1]*ray[1]+n[k+2]*ray[2])>0;
    const key=(ground?-id-1:id*2+(flip?1:0));
    let light=this.lighting.get(key);
    if(!light){
      const floorIndex=x+z*nx;
      let normal:Triple;
      if(ground){
        const x0=Math.max(0,x-1),x1=Math.min(nx-1,x+1),z0=Math.max(0,z-1),z1=Math.min(nz-1,z+1);
        normal=[-(this.floorY[x1+z*nx]-this.floorY[x0+z*nx])/((x1-x0)*cell),1,-(this.floorY[x+z1*nx]-this.floorY[x+z0*nx])/((z1-z0)*cell)];
      }else normal=[n[k],n[k+1],n[k+2]];
      const len=Math.hypot(...normal);
      if(len<.00001)normal=[0,1,0];else normal=normal.map(v=>v*(flip?-1:1)/len) as Triple;
      const pos:Triple=[low[0]+(x+.5)*cell,ground?this.floorY[floorIndex]+.08:low[1]+(y+.5)*cell,low[2]+(z+.5)*cell];
      if(!ground)for(let c=0;c<3;c++)pos[c]+=normal[c]*cell*.46;
      pos[1]=Math.max(pos[1],this.floorY[floorIndex]+.08);
      const skip=ground?-1:id;
      let sky=0;
      for(const v of skyRays){const cos=dot(normal,v);if(cos>0)sky+=2/skyRays.length*cos*this.trace(pos,v,undefined,skip);}
      const energies=[Math.min(1,sky),...this.sunRays.map(v=>{const cos=dot(normal,v);return cos>0?cos*this.trace(pos,v,undefined,skip):0;})];
      light=new Float32Array(energies.length*3);
      for(let j=0;j<energies.length;j++)for(let c=0;c<3;c++){
        const albedo=ground?this.floorColor[k+c]:clamp01(this.colors[k+c]/this.area[id]);
        light[j*3+c]=energies[j]*albedo;
        if(!Number.isFinite(light[j*3+c]))throw Error('Invalid first hit '+JSON.stringify({id,x,y,z,ground,c,j,albedo,e:energies[j],normal,pos}));
      }
      this.lighting.set(key,light);
    }
    for(let j=0;j<light.length;j++)out[j]+=weight*light[j];
  }
  bake(onSlice?:(z:number)=>void) {
    for(let i=0;i<columns;i++){
      const area=this.groundCover[i];if(!area)continue;
      const f=clamp01(area/(cell*cell));
      for(let c=0;c<3;c++)this.floorColor[3*i+c]=this.floorColor[3*i+c]*(1-f)+this.groundPigment[3*i+c]/area*f;
    }
    const skyOffset=TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES;
    const result=new Uint8Array(skyOffset+PROBE_TEXELS);result.set(transferHeader(2));
    const rays=probeRays.map(()=>new Float64Array(TRANSFER_BYTES)),accum=new Float64Array(TRANSFER_BYTES);
    for(let z=0;z<PROBE_COUNT[2];z++){
      for(let y=0;y<PROBE_COUNT[1];y++)for(let x=0;x<PROBE_COUNT[0];x++){
        const px=PROBE_ORIGIN[0]+x*PROBE_SPACING[0],pz=PROBE_ORIGIN[2]+z*PROBE_SPACING[2];
        const col=Math.floor((px-low[0])/cell)+nx*Math.floor((pz-low[2])/cell);
        const py=Math.max(PROBE_ORIGIN[1]+y*PROBE_SPACING[1],this.floorY[col]+.16),origin:Triple=[px,py,pz];
        for(let r=0;r<rays.length;r++){
          const coefficients=rays[r];coefficients.fill(0);
          coefficients[TRANSFER_BYTES-1]=this.trace(origin,probeRays[r],coefficients);
        }
        for(let face=0;face<6;face++){
          accum.fill(0);
          let visibleSky=0;
          for(let r=0;r<rays.length;r++)if(kernel[face][r]>0){
            visibleSky+=skyKernel[face][r]*rays[r][TRANSFER_BYTES-1];
            const w=kernel[face][r];for(let k=0;k<TRANSFER_BYTES;k++)accum[k]+=w*rays[r][k];
          }
          const texel=texelIndex(x,y,z,face);
          result[skyOffset+texel]=Math.round(255*clamp01(visibleSky));
          const p=TRANSFER_HEADER+texel*TRANSFER_BYTES;
          result[p]=Math.round(255*clamp01(accum[TRANSFER_BYTES-1]));
          for(let k=1;k<TRANSFER_BYTES;k++)result[p+k]=packTransfer(accum[k-1]);
        }
      }
      onSlice?.(z);
    }
    this.stats.secondarySurfaces=this.lighting.size;
    return result;
  }
}
