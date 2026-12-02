import {
  BufferGeometry, Float32BufferAttribute, InstancedMesh, SkinnedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, Vector3, type Side,
} from 'three';
import { knownOpaqueMap } from './vehicle-map-coverage';

// The beauty camera uses layer zero. Each cascade also sees rigid depth-only geometry.
export const RIGID_SHADOW_LAYER = 30;

function rigidCaster(object: Object3D): object is Mesh<BufferGeometry, MeshBasicMaterial | MeshStandardMaterial> {
  if (!(object instanceof Mesh) || !object.visible || !object.castShadow || object.layers.mask !== 1) return false;
  const material = object.material;
  if (!(material instanceof MeshStandardMaterial || material instanceof MeshBasicMaterial)) return false;
  if (!material.visible || (material.map && !knownOpaqueMap(material.map)) || material.alphaMap || material.alphaTest || material.transparent ||
      material.alphaHash || material.alphaToCoverage || material.vertexColors || object.customDepthMaterial || object.customDistanceMaterial ||
      material.opacity !== 1 || material.wireframe || material.clippingPlanes?.length ||
      ('transmission' in material && material.transmission) || ('displacementMap' in material && material.displacementMap)) return false;
  const geometry = object.geometry;
  if (object instanceof InstancedMesh || object instanceof SkinnedMesh || Object.keys(geometry.morphAttributes).length ||
      geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return false;
  if (object.matrixAutoUpdate) object.updateMatrix();
  return object.matrix.determinant() > 0;
}

/** Direct child meshes in these authored vehicle groups are rigid. Wheels, steering
 * and the driver's head each have their own animated parent and remain independent. */
export function batchVehicleCasters(root: Object3D): void {
  const parents: Object3D[] = [];
  root.traverse(object => { if (object.children.length > 1) parents.push(object); });
  for (const parent of parents) batchRigidSiblings(parent, 'rigid-vehicle-shadow');
}

/** The settlement flattens static geometry into direct child meshes. Its child
 * groups contain the animated windsock and light fixtures and stay independent. */
export function batchSettlementCasters(settlement: Object3D): void {
  batchRigidSiblings(settlement, 'rigid-building-shadow');
}

function batchRigidSiblings(parent: Object3D, name: string): void {
  const buckets = new Map<Side, Mesh<BufferGeometry, MeshBasicMaterial | MeshStandardMaterial>[]>();
  for (const mesh of parent.children) {
    if (!rigidCaster(mesh)) continue;
    const side = mesh.material.shadowSide ?? mesh.material.side;
    if (!buckets.has(side)) buckets.set(side, []);
    buckets.get(side)!.push(mesh);
  }
  for (const [side, meshes] of buckets) {
    if (meshes.length < 2) continue;
    const positions: number[] = [], indices: number[] = [];
    const position = new Vector3();
    for (const mesh of meshes) {
      const geometry = mesh.geometry, attribute = geometry.getAttribute('position');
      const offset = positions.length / 3;
      for (let i = 0; i < attribute.count; i++) {
        position.fromBufferAttribute(attribute, i).applyMatrix4(mesh.matrix);
        positions.push(position.x, position.y, position.z);
      }
      if (geometry.index) {
        for (const index of geometry.index.array) indices.push(offset + index);
      } else {
        for (let i = 0; i < attribute.count; i++) indices.push(offset + i);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const material = new MeshBasicMaterial({ side });
    const batch = new Mesh(geometry, material);
    batch.name = name;
    batch.layers.set(RIGID_SHADOW_LAYER);
    batch.castShadow = true;
    parent.add(batch);
    for (const mesh of meshes) mesh.castShadow = false;
    geometry.addEventListener('dispose', () => material.dispose());
  }
}
