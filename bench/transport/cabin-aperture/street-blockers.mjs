/** A conservative geometric control: which upward aperture rays encounter opaque rigid street meshes? */
import { Box3, BufferGeometry, Matrix4, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export function solidStreet(roots) {
  const boxes=[],cache=new WeakMap(),inst=new Matrix4();
  for(const [category,root] of roots) {
    root.updateMatrixWorld(true);
    root.traverseVisible(o=>{
      if(!o.isMesh||!o.layers.isEnabled(0)||o.isSkinnedMesh||
        /contact.occlusion|underbody.contact|shadow.caster|shadow.proxy/i.test(o.name))return;
      const m=o.material;
      // Unknown MRT, deformation, opacity or foliage coverage disqualifies the mesh.
      if(Array.isArray(m)||!m.visible||!m.isMeshStandardMaterial||m.transparent||
        m.opacity!==1||m.transmission>0||m.alphaTest>0||m.alphaMap||m.positionNode||
        m.opacityNode||m.alphaTestNode||o.geometry.morphAttributes.position?.length)return;
      const g=o.geometry;
      if(!(g instanceof BufferGeometry)||!g.getAttribute('position')||g.drawRange.count===0)return;
      if(!g.boundingBox)g.computeBoundingBox();
      const count=o.isInstancedMesh?o.count:1;
      for(let i=0;i<count;i++){
        const world=o.matrixWorld.clone();
        if(o.isInstancedMesh){o.getMatrixAt(i,inst);world.multiply(inst);}
        boxes.push({category, name:o.name||m.name,geometry:g,side:m.side,
          bounds:new Box3().copy(g.boundingBox).applyMatrix4(world),inverse:world.clone().invert()});
      }
    });
  }
  const ray=new Ray(),local=new Ray(),tmp=new Vector3();
  function hit(origin,direction) {
    ray.set(origin,direction);
    for(const o of boxes){
      if(!ray.intersectBox(o.bounds,tmp))continue;
      let bvh=cache.get(o.geometry);
      if(!bvh){bvh=new MeshBVH(o.geometry,{indirect:true});cache.set(o.geometry,bvh);}
      local.copy(ray).applyMatrix4(o.inverse);
      if(bvh.raycastFirst(local,o.side,1e-6))return o.category;
    }
    return null;
  }
  return {hit,meshInstances:boxes.length};
}

export function flagRigidBlockers(bytes, architectures, vehicles) {
  const rows=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  const flags=new Uint8Array(rows.length/12),o=new Vector3(),d=new Vector3();
  for(let i=0;i<flags.length;i++){
    const j=12*i;
    if(rows[j+10]!==0||rows[j+4]<=0)continue;
    o.fromArray(rows,j);d.fromArray(rows,j+3);
    if(architectures.hit(o,d))flags[i]|=1;
    if(vehicles.hit(o,d))flags[i]|=2;
  }
  return flags;
}
