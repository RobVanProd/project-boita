import type { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { Fn, float, interleavedGradientNoise, normalView, positionViewDirection, screenCoordinate, vec4 } from 'three/tsl';

// CarConcept authors its clear glass as a single surface with transmission 1
// and glTF's default IOR of 1.5. Both outer air interfaces reflect light.
const sheetReflection = Fn(() => {
  const incidence = normalView.dot(positionViewDirection).abs().clamp(0, 1);
  const index = float(1.5);
  const refracted = incidence.mul(incidence).oneMinus().div(index.mul(index)).oneMinus().sqrt();
  const s = incidence.sub(refracted.mul(index)).div(incidence.add(refracted.mul(index))).pow2();
  const p = refracted.sub(incidence.mul(index)).div(refracted.add(incidence.mul(index))).pow2();
  // For a clear parallel sheet each polarization retains its own reflectance
  // through successive internal bounces. Average the two completed sums.
  return s.div(s.add(1)).add(p.div(p.add(1)));
});

export function setCabinGlazing(material: MeshPhysicalNodeMaterial, front: boolean) {
  if (front) {
    // The lit mirror lobe supplies incident radiance. Alpha weights it against
    // the cabin once, including both interfaces of the sheet.
    material.color.setRGB(1, 1, 1);
    material.metalness = 1;
    material.roughness = .045;
    material.opacityNode = sheetReflection();
  }

  // Retain an opaque pillar, seat or floor behind the clear pane in the depth
  // map. A transmitted shadow texel skips the pane and sees its next blocker.
  material.castShadowNode = Fn(() => {
    interleavedGradientNoise(screenCoordinate.xy.floor()).greaterThanEqual(sheetReflection()).discard();
    return vec4(0, 0, 0, 1);
  })();
}
