import { MeshPhysicalNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import type { NodeBuilder } from 'three/webgpu';
import type { LightingModelDirectInput } from 'three/src/nodes/core/LightingModel.js';
import type { MeshPhysicalNodeMaterialParameters } from 'three/src/materials/nodes/MeshPhysicalNodeMaterial.js';
import { diffuseColor, exp, float, normalView, vec3 } from 'three/tsl';

/**
 * Estimated RGB absorption coefficients (m^-1), not measured species data.
 * Green absorption is weaker, producing the familiar backlit green leaf.
 * The model is a thin Lambertian BTDF and deliberately does not refract the
 * framebuffer like glass or add unshadowed emissive light to foliage.
 */
export const LEAF_ABSORPTION_PER_METRE = [7000, 2600, 10000] as const;
export const LEAF_DIFFUSE_SCATTER_FRACTION = .34;

export function leafTransmittance(thicknessMetres: number, incidentCosine: number): [number, number, number] {
  const cosine = Math.max(0, Math.min(1, incidentCosine));
  const path = thicknessMetres / Math.max(.08, cosine);
  const fresnel = .04 + .96 * (1 - cosine) ** 5;
  return LEAF_ABSORPTION_PER_METRE.map(coefficient => Math.exp(-coefficient * path)
    * LEAF_DIFFUSE_SCATTER_FRACTION * (1 - fresnel)) as [number, number, number];
}

class ThinLeafLightingModel extends PhysicalLightingModel {
  constructor(private leafThicknessMetres: number) { super(); }
  override direct(input: LightingModelDirectInput, builder: NodeBuilder): void {
    super.direct(input, builder);
    const {lightDirection, lightColor, reflectedLight} = input;
    const backCosine = normalView.negate().dot(lightDirection).clamp(0, 1);
    const pathLength = float(this.leafThicknessMetres).div(backCosine.max(.08));
    const absorption = exp(vec3(...LEAF_ABSORPTION_PER_METRE).mul(pathLength.negate()));
    const fresnel = float(.04).add(float(1).sub(backCosine).pow(5).mul(.96));
    const availableEnergy = float(1).sub(diffuseColor.rgb).clamp(0, 1);
    const transmittance = absorption.mul(LEAF_DIFFUSE_SCATTER_FRACTION)
      .mul(float(1).sub(fresnel)).mul(availableEnergy);
    // lightColor already includes each light's shadow factor in r181 AnalyticLightNode.
    reflectedLight.directDiffuse.addAssign(lightColor.mul(backCosine).mul(transmittance).mul(1 / Math.PI));
  }
}

/** Diffuse transmission for thin tissue, without a framebuffer transmission pass. */
export class ThinLeafMaterial extends MeshPhysicalNodeMaterial {
  static override get type() { return 'BiotaThinLeafMaterial'; }
  constructor(parameters: MeshPhysicalNodeMaterialParameters, public leafThicknessMetres = .00023) {
    super(parameters);
    this.name = `BIOTA thin leaf (${Math.round(leafThicknessMetres * 1e6)} micrometres)`;
  }
  override setupLightingModel() { return new ThinLeafLightingModel(this.leafThicknessMetres); }
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}:leaf-thickness=${this.leafThicknessMetres}`; }
}
