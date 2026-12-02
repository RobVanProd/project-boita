import { Mesh, SkinnedMesh } from 'three';

/** The mirror renders a second mesh, with the authored geometry, materials and
 * live deformation data. The source armature stays attached to the street. */
export function createTrafficReflectionDonor(source: Mesh): Mesh {
  let donor: Mesh;
  if (source instanceof SkinnedMesh) {
    const skin = new SkinnedMesh(source.geometry, source.material);
    skin.bindMode = source.bindMode;
    skin.bind(source.skeleton, source.bindMatrix);
    skin.bindMatrixInverse.copy(source.bindMatrixInverse);
    // A changing pose can move limbs outside a cached rest-pose sphere.
    skin.frustumCulled = false;
    donor = skin;
  } else {
    donor = new Mesh(source.geometry, source.material);
  }
  donor.morphTargetInfluences = source.morphTargetInfluences;
  donor.matrixAutoUpdate = false;
  donor.name = source.name;
  return donor;
}
