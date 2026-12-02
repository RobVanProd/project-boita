import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Material, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** A six-face block with twelve planar edge bevels and eight clipped corners. */
function chamferedBox(size:[number,number,number],r:number) {
  const pos:number[]=[],normals:number[]=[],uv:number[]=[],index:number[]=[];
  const half=size.map(v=>v*.5), axes=[0,1,2] as const;
  function corner(face:number,signs:number[]) {
    return new Vector3(...signs.map((s,a)=>s*(half[a]-(a===face?0:r))) as [number,number,number]);
  }
  function polygon(points:Vector3[]) {
    const n=new Vector3().crossVectors(points[1].clone().sub(points[0]),points[2].clone().sub(points[0])).normalize();
    if(n.dot(points[0])<0){points.reverse();n.negate();}
    const a=pos.length/3, abs=n.toArray().map(Math.abs);
    const dominant=abs.indexOf(Math.max(...abs)),u=dominant===0?2:0,v=dominant===1?2:1;
    const normalSign=Math.sign(n.getComponent(dominant));
    const signU=dominant===0?-normalSign:dominant===2?normalSign:1;
    const signV=dominant===1?-normalSign:1;
    for(const point of points){
      pos.push(...point.toArray());normals.push(...n.toArray());
      uv.push(signU*point.getComponent(u)/size[u]+.5,signV*point.getComponent(v)/size[v]+.5);
    }
    index.push(a,a+1,a+2);
    if(points.length===4)index.push(a,a+2,a+3);
  }
  for(const face of axes)for(const s of [-1,1]){
    const a=(face+1)%3,b=(face+2)%3;
    polygon([[-1,-1],[1,-1],[1,1],[-1,1]].map(([sa,sb])=>{
      const signs=[0,0,0];signs[face]=s;signs[a]=sa;signs[b]=sb;return corner(face,signs);
    }));
  }
  for(const along of axes)for(const sa of [-1,1])for(const sb of [-1,1]){
    const a=(along+1)%3,b=(along+2)%3;
    const start=[0,0,0];start[along]=-1;start[a]=sa;start[b]=sb;
    const end=start.slice();end[along]=1;
    polygon([corner(a,start),corner(a,end),corner(b,end),corner(b,start)]);
  }
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    polygon(axes.map(face=>corner(face,[x,y,z])));
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(index);return geometry;
}

export function box(parent: Object3D, size: [number, number, number], p: [number, number, number], material: Material, bevel = 0): Mesh {
  const radius=Math.min(bevel,...size.map(v=>v*.3));
  let geometry:BufferGeometry;
  if(radius<=0)geometry=new BoxGeometry(...size);
  else if(radius<=.041)geometry=chamferedBox(size,radius);
  else geometry=new RoundedBoxGeometry(...size,radius<.068?1:2,radius);
  const mesh = new Mesh(geometry, material); mesh.position.set(...p); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
export function rod(parent: Object3D, a: Vector3, b: Vector3, radius: number, material: Material, radiusEnd = radius, segments = 8): Mesh {
  const d = b.clone().sub(a); const m = new Mesh(new CylinderGeometry(radiusEnd, radius, d.length(), segments), material);
  m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
export function quad(parent: Object3D, points: [number, number, number][], material: Material, uvScale: [number, number] = [1, 1]): Mesh {
  const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, uvScale[0], 0, uvScale[0], uvScale[1], 0, uvScale[1]], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
}

/** Merge static opaque geometry by material while preserving world-space placement. */
export function batchStatic(source: Group): Group {
  source.updateMatrixWorld(true);
  const buckets = new Map<string, { material: Material; geometries: BufferGeometry[]; cast: boolean; receive: boolean }>();
  source.traverse(object => {
    if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
    const key = `${object.material.uuid}:${object.castShadow}:${object.receiveShadow}:${object.geometry.getAttribute('color')?.itemSize ?? 0}`;
    let bucket = buckets.get(key);
    if (!bucket) { bucket = { material: object.material, geometries: [], cast: object.castShadow, receive: object.receiveShadow }; buckets.set(key, bucket); }
    let geo = object.geometry.clone(); if (geo.index) geo = geo.toNonIndexed();
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) geo.deleteAttribute(name);
    geo.applyMatrix4(object.matrixWorld); bucket.geometries.push(geo);
  });
  const out = new Group(); out.name = source.name;
  for (const [key, bucket] of buckets) {
    const geometry = mergeGeometries(bucket.geometries, false);
    if (!geometry) throw new Error(`Could not merge static geometry ${key}`);
    geometry.computeBoundingSphere(); geometry.computeBoundingBox();
    const mesh = new Mesh(geometry, bucket.material); mesh.name = bucket.material.name || 'static-batch'; mesh.castShadow = bucket.cast; mesh.receiveShadow = bucket.receive; out.add(mesh);
    for (const g of bucket.geometries) g.dispose();
  }
  const originalGeometries = new Set<BufferGeometry>(); source.traverse(o => { if (o instanceof Mesh) originalGeometries.add(o.geometry); }); for (const g of originalGeometries) g.dispose();
  return out;
}
