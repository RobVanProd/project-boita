import { BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Rejected benchmark variant for the four immobile City Sample vehicles. */
export function batchParkedWheels(car: Group) {
  car.updateWorldMatrix(true, true);
  const inverse = car.matrixWorld.clone().invert();
  const materials = new Map<MeshStandardMaterial, Mesh<BufferGeometry, MeshStandardMaterial>[]>();
  for (const corner of ['FL', 'FR', 'RL', 'RR']) {
    const pivot = car.getObjectByName('BIOTA_Wheel_' + corner);
    if (!pivot) return;
    pivot.traverseVisible(object => {
      if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)
          || object.material.transparent || object instanceof SkinnedMesh || object instanceof InstancedMesh
          || object.children.length || Object.keys(object.geometry.morphAttributes).length) return;
      const parts = materials.get(object.material) ?? [];
      parts.push(object);
      materials.set(object.material, parts);
    });
  }

  for (const [material, parts] of materials) {
    if (parts.length < 2) continue;
    const first = parts[0];
    if (parts.some(mesh => mesh.layers.mask !== first.layers.mask || mesh.castShadow !== first.castShadow
        || mesh.receiveShadow !== first.receiveShadow || mesh.renderOrder !== first.renderOrder)) continue;
    const copies = parts.map(mesh => {
      const toCar = new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      return mesh.geometry.clone().applyMatrix4(toCar);
    });
    const geometry = mergeGeometries(copies, false);
    for (const copy of copies) copy.dispose();
    if (!geometry) continue;
    const batch = new Mesh(geometry, material);
    batch.name = 'Parked wheels ' + material.name;
    batch.layers.mask = first.layers.mask;
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    batch.renderOrder = first.renderOrder;
    car.add(batch);
    for (const mesh of parts) mesh.removeFromParent();
  }
}
