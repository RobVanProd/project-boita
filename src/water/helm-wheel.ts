import { Mesh, MeshStandardMaterial, TorusGeometry } from 'three';

/** Shared seating datum. The indexed rim is also used to place the skipper's fingers. */
export function helmWheel(material: MeshStandardMaterial) {
  const wheel = new Mesh(new TorusGeometry(0.145, 0.014, 6, 24), material);
  wheel.position.set(0.16, 1.31, -0.35);
  wheel.rotation.x = -0.33;
  return wheel;
}
