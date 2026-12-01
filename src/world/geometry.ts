import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Material, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function box(parent: Object3D, size: [number, number, number], p: [number, number, number], material: Material, bevel = 0): Mesh {
  const geometry = bevel > 0 ? new RoundedBoxGeometry(...size, 2, Math.min(bevel, ...size.map(v => v * .3))) : new BoxGeometry(...size);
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
