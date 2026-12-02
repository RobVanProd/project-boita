import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/** The wheel splits one physical rim between two materials. Test the combined
 * triangle shell in pivot space so a ray crosses the complete circumference. */
export function driverRimSurface(pivot:Group) {
  const positions:number[]=[];
  pivot.updateWorldMatrix(true,true);
  pivot.traverse(m=>{
    if(!(m instanceof Mesh) || !/InteriorSteeringWheel0[12]/.test(m.name))return;
    const into=pivot.matrixWorld.clone().invert().multiply(m.matrixWorld);
    const p=m.geometry.attributes.position, idx=m.geometry.index;
    const v=new Vector3();
    for(let i=0;i<(idx?.count??p.count);i++)positions.push(...v.fromBufferAttribute(p,idx?idx.getX(i):i).applyMatrix4(into).toArray());
  });
  const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  const bvh=new MeshBVH(geo);
  const rays=[[.31,.83,.46],[-.56,.77,-.29],[.64,-.34,.71]].map(d=>new Vector3(...d as [number,number,number]).normalize());
  const parity=(p:Vector3,dir:Vector3)=>{
    const hits=bvh.raycast(new Ray(p,dir),DoubleSide).map(h=>h.distance).filter(n=>n>1e-7).sort((a,b)=>a-b);
    let count=0,last=-Infinity;
    for(const h of hits)if(h-last>1e-6){count++;last=h;}
    return Boolean(count%2);
  };
  return {bvh,geometry:geo,inside:(p:Vector3)=>rays.every(dir=>parity(p,dir)),parity};
}
