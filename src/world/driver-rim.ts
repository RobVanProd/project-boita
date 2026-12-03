/** Cross sections of the imported steering rim in wheel space. A material seam
 * can divide one cross section into several meshes. Intersect all faces first. */
import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import grip from './driver-grip.json';

type Edge=[Vector3,Vector3];
type Point=[number,number];
const tau=2*Math.PI, sectors=384, directions=64;

export function steeringRimProfile(edges:Edge[]) {
  const axisRadius=new Float32Array(sectors),axisZ=new Float32Array(sectors);
  const radius=new Float32Array(sectors*directions);
  for(let i=0;i<sectors;i++) {
    const angle=tau*(i+.27)/sectors,cs=Math.cos(angle),sn=Math.sin(angle);
    let r0=Infinity,r1=-Infinity,z0=Infinity,z1=-Infinity;
    const segments:[Point,Point][]=[];
    // The edge list is grouped in triplets in original triangle order.
    for(let j=0;j<edges.length;j+=3) {
      const hits:Point[]=[];
      for(let k=0;k<3;k++) {
        const [a,b]=edges[j+k];
        const u=a.y*cs-a.x*sn,v=b.y*cs-b.x*sn;
        if((u>0)===(v>0))continue;
        const f=u/(u-v),rr=(a.x+(b.x-a.x)*f)*cs+(a.y+(b.y-a.y)*f)*sn;
        if(rr<.05)continue;
        const zz=a.z+f*(b.z-a.z);
        r0=Math.min(r0,rr);r1=Math.max(r1,rr);z0=Math.min(z0,zz);z1=Math.max(z1,zz);
        hits.push([rr,zz]);
      }
      if(hits.length===2)segments.push([hits[0],hits[1]]);
    }
    if(!segments.length)throw Error('Missing rim cross section');
    const cr=(r0+r1)/2,cz=(z0+z1)/2;
    axisRadius[i]=cr;axisZ[i]=cz;
    for(let d=0;d<directions;d++) {
      const u=Math.cos(d*tau/directions),v=Math.sin(d*tau/directions);
      let outer=0;
      for(const [a,b] of segments) {
        const aa=(a[1]-cz)*u-(a[0]-cr)*v,bb=(b[1]-cz)*u-(b[0]-cr)*v;
        if((aa>0)===(bb>0))continue;
        const f=aa/(aa-bb);
        outer=Math.max(outer,(a[0]+(b[0]-a[0])*f-cr)*u+(a[1]+(b[1]-a[1])*f-cz)*v);
      }
      radius[i*directions+d]=outer;
    }
  }
  function centreAt(angle:number) {
    const u=(angle/tau+2)*sectors-.27,lo=Math.floor(u)%sectors,hi=(lo+1)%sectors,f=u-Math.floor(u);
    const r=axisRadius[lo]+f*(axisRadius[hi]-axisRadius[lo]);
    return new Vector3(r*Math.cos(angle),r*Math.sin(angle),axisZ[lo]+f*(axisZ[hi]-axisZ[lo]));
  }
  return {axisRadius,axisZ,radius,centreAt};
}

/** Update the soft tissue only while the grip feeds across a different part of
 * the noncircular tube. During ordinary steering hand and rim rotate together. */
export function fitRimPads(g:BufferGeometry,base:number[],pivot:Vector3,
  rest:Quaternion,contact:Vector3,profile:ReturnType<typeof steeringRimProfile>, indices:number[]) {
  const pos=g.getAttribute('position') as Float32BufferAttribute,norm=g.getAttribute('normal') as Float32BufferAttribute;
  pos.setUsage(DynamicDrawUsage);norm.setUsage(DynamicDrawUsage);
  const groupCount=Math.max(...grip.normalGroup)+1;
  const sum=new Float32Array(groupCount*3);
  const inverse=rest.clone().invert(),p=new Vector3(),dv=new Vector3();
  const ids=grip.blend.map((w,i)=>w===255?i:-1).filter(i=>i>=0);
  const wheel=ids.map(i=>new Vector3().fromArray(base,i*3).sub(pivot).applyQuaternion(inverse).sub(contact));
  const crossSection=(x:number,y:number)=> {
    const sector=(Math.atan2(y,x)/tau+1)*sectors-.27+sectors;
    const lo=Math.floor(sector)%sectors,hi=(lo+1)%sectors,f=sector-Math.floor(sector);
    return {lo,hi,f,radius:profile.axisRadius[lo]*(1-f)+profile.axisRadius[hi]*f,
      z:profile.axisZ[lo]*(1-f)+profile.axisZ[hi]*f};
  };
  const restPads=wheel.map(vertex=>{
    const x=vertex.x+contact.x,y=vertex.y+contact.y;
    const section=crossSection(x,y),radial=Math.hypot(x,y)-section.radius,depth=vertex.z+contact.z-section.z;
    const weight=Math.min(1,Math.max(0,(.055-Math.hypot(radial,depth))/.020));
    return {radial,depth,weight};
  });
  let lastFeed=Infinity;
  return (anchor:Vector3,turn:number,feed:number)=>{
    if(Math.abs(feed-lastFeed)<.0005)return;
    lastFeed=feed;
    const cs=Math.cos(turn),sn=Math.sin(turn);
    for(let m=0;m<ids.length;m++) {
      const v=wheel[m],i=ids[m],k=i*3;
      p.set(cs*v.x-sn*v.y+anchor.x,sn*v.x+cs*v.y+anchor.y,v.z+anchor.z);
      const r=Math.hypot(p.x,p.y);
      const {lo,hi,f,radius,z}=crossSection(p.x,p.y);
      const rawRadial=r-radius,rawDepth=p.z-z;
      const pad=restPads[m];
      // Transport the pad on its original side of the tube as the hand
      // passes the flattened rim. Reprojection alone can split a fingertip.
      const dr=rawRadial+(pad.radial-rawRadial)*pad.weight;
      const dz=rawDepth+(pad.depth-rawDepth)*pad.weight;
      const dist=Math.hypot(dr,dz);
      if(dist>.055||dist<1e-7){pos.setXYZ(i,base[k],base[k+1],base[k+2]);continue;}
      const angle=(Math.atan2(dz,dr)/tau+1)*directions;
      const j=Math.floor(angle)%directions,next=(j+1)%directions,s=angle-Math.floor(angle);
      const a=profile.radius[lo*directions+j]*(1-s)+profile.radius[lo*directions+next]*s;
      const b=profile.radius[hi*directions+j]*(1-s)+profile.radius[hi*directions+next]*s;
      const offset=Math.max(0,a+(b-a)*f+.00105-dist)/dist;
      const radial=(dr-rawRadial+dr*offset)/r;
      dv.set((cs*p.x+sn*p.y)*radial,(-sn*p.x+cs*p.y)*radial,dz-rawDepth+dz*offset).applyQuaternion(rest);
      pos.setXYZ(i,base[k]+dv.x,base[k+1]+dv.y,base[k+2]+dv.z);
    }
    // Restore smooth normals on the original sculpt, including UV island seams.
    sum.fill(0);
    const points=pos.array;
    for(let j=0;j<indices.length;j+=3) {
      const ai=indices[j]*3,bi=indices[j+1]*3,ci=indices[j+2]*3;
      const bx=points[bi]-points[ai],by=points[bi+1]-points[ai+1],bz=points[bi+2]-points[ai+2];
      const cx=points[ci]-points[ai],cy=points[ci+1]-points[ai+1],cz=points[ci+2]-points[ai+2];
      const nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx;
      for(let h=0;h<3;h++) {
        const t=3*grip.normalGroup[indices[j+h]];sum[t]+=nx;sum[t+1]+=ny;sum[t+2]+=nz;
      }
    }
    for(let j=0;j<sum.length;j+=3){
      const n=Math.hypot(sum[j],sum[j+1],sum[j+2])||1;
      sum[j]/=n;sum[j+1]/=n;sum[j+2]/=n;
    }
    for(let i=0;i<grip.normalGroup.length;i++){
      const j=grip.normalGroup[i]*3;norm.setXYZ(i,sum[j],sum[j+1],sum[j+2]);
    }
    pos.needsUpdate=true;norm.needsUpdate=true;
  };
}
