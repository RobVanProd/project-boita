import { Color, InstancedMesh, Matrix4, Mesh, Sphere, type BufferGeometry, type Material, type Object3D, type Vector3 } from 'three';

interface Member {
  matrix: Matrix4;
  color?: Color;
}

function compareMembers(a: Member, b: Member) {
  for (let i = 0; i < 16; i++) {
    const difference = a.matrix.elements[i] - b.matrix.elements[i];
    if (difference) return difference;
  }
  return (a.color?.r ?? 1) - (b.color?.r ?? 1) || (a.color?.g ?? 1) - (b.color?.g ?? 1) ||
    (a.color?.b ?? 1) - (b.color?.b ?? 1);
}

/** A static probe sees physical placements. Runtime draw/culling partitions can change independently. */
export function roadsideDonors(roots: Object3D[], centre: Vector3, radius: number) {
  const donors: Mesh<BufferGeometry, Material>[] = [];
  const batches = new Map<string, { source: InstancedMesh<BufferGeometry, Material>; members: Member[] }>();
  const bounds = new Sphere();
  const world = new Matrix4();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse(mesh => {
      if (!(mesh instanceof Mesh) || Array.isArray(mesh.material) || mesh.material.transparent ||
          mesh.userData.grassCell || mesh.name.includes('grass') || mesh.name.includes('rosettes')) return;
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (!(mesh instanceof InstancedMesh)) {
        if (bounds.copy(geometry.boundingSphere).applyMatrix4(mesh.matrixWorld).distanceToPoint(centre) <= radius) {
          donors.push(mesh);
        }
        return;
      }
      // Keep direct and instanced colour paths distinct even if the source material is shared.
      const key = [geometry.id, mesh.material.id, mesh.name, Boolean(mesh.instanceColor)].join('|');
      let batch = batches.get(key);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, world);
        world.premultiply(mesh.matrixWorld);
        if (bounds.copy(geometry.boundingSphere).applyMatrix4(world).distanceToPoint(centre) > radius) continue;
        if (!batch) {
          batch = { source: mesh, members: [] };
          batches.set(key, batch);
        }
        const member: Member = { matrix: world.clone() };
        if (mesh.instanceColor) mesh.getColorAt(i, member.color = new Color());
        batch.members.push(member);
      }
    });
  }
  for (const { source, members } of batches.values()) {
    const donor = new InstancedMesh(source.geometry, source.material, members.length);
    donor.name = source.name;
    members.sort(compareMembers).forEach(({ matrix, color }, i) => {
      donor.setMatrixAt(i, matrix);
      if (color) donor.setColorAt(i, color);
    });
    donor.computeBoundingSphere();
    donors.push(donor);
  }
  return donors;
}
