import { MeshPhysicalNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import type { Node, NodeBuilder } from 'three/webgpu';
import type { LightingModelDirectInput } from 'three/src/nodes/core/LightingModel.js';
import type { MeshPhysicalNodeMaterialParameters } from 'three/src/materials/nodes/MeshPhysicalNodeMaterial.js';
import { attribute, diffuseColor, exp, float, mix, normalView, roughness, smoothstep, specularColor, vec3 } from 'three/tsl';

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

export type LeafKind = 'broadleaf' | 'feather-palm' | 'fan-palm' | 'sea-grape' | 'grass';
// Estimated variation in the waxy dielectric lobe and red pigment absorption.
// Thickness is in metres; the photographed or authored albedo carries the hue.
const LEAF_SURFACE: Record<LeafKind, {wax:number;roughness:number;redAbsorption:number}> = {
  broadleaf:{wax:.80,roughness:-.10,redAbsorption:1},
  'feather-palm':{wax:.93,roughness:-.16,redAbsorption:.94},
  'fan-palm':{wax:.87,roughness:-.13,redAbsorption:.91},
  'sea-grape':{wax:1,roughness:-.23,redAbsorption:1.08},
  grass:{wax:.63,roughness:-.06,redAbsorption:.86},
};

class ThinLeafLightingModel extends PhysicalLightingModel {
  readonly sheetTransmittance?: Node;
  private thickness: Node;
  private absorption: Node;
  constructor(private leafThicknessMetres: number, private leafKind:LeafKind, diffuseSheet=false) {
    super();this.thickness=float(leafThicknessMetres);this.absorption=vec3(...LEAF_ABSORPTION_PER_METRE);
    if(diffuseSheet) {
      // Effective Lambertian transmission for a thin scattering sheet. The identical
      // closure in the offline control reserves reflected energy before transmission.
      this.sheetTransmittance=exp(this.absorption.mul(-leafThicknessMetres))
        .mul(LEAF_DIFFUSE_SCATTER_FRACTION*.96).mul(float(1).sub(diffuseColor.rgb).clamp());
    }
  }
  override start(builder:NodeBuilder) {
    if(this.sheetTransmittance){super.start(builder);return;}
    // Both procedural and scanned foliage retain a planted, height-normalized
    // bend attribute, including in the velocity path. This stable rest value
    // distinguishes light-exposed tips from sheltered leaves without imposing
    // an additional shadow term on either direct light or baked irradiance.
    const exposure=attribute('bend','float').clamp(0,1);
    const tissue=LEAF_SURFACE[this.leafKind];
    // Existing brown margins, dry grass and senescent fronds provide the
    // age signal. Never infer age from the received lighting or the camera.
    const dry=smoothstep(.92,1.43,diffuseColor.r.div(diffuseColor.g.max(.008))).toVar();
    this.thickness=float(this.leafThicknessMetres).mul(mix(.79,1.18,exposure)).mul(mix(1,.78,dry)).toVar();
    const healthy=vec3(7000*tissue.redAbsorption,2600,10000);
    this.absorption=mix(healthy,vec3(3900,5100,10500),dry).toVar();
    roughness.assign(roughness.add(float(tissue.roughness).mul(exposure.mul(.35).add(.65))).add(dry.mul(.18)).clamp(.28,.98));
    specularColor.mulAssign(float(tissue.wax).mul(mix(1,.65,dry)));
    super.start(builder);
  }
  override direct(input: LightingModelDirectInput, builder: NodeBuilder): void {
    super.direct(input, builder);
    const {lightDirection, lightColor, reflectedLight} = input;
    const backCosine = normalView.negate().dot(lightDirection).clamp(0, 1);
    if(this.sheetTransmittance) {
      reflectedLight.directDiffuse.addAssign(lightColor.mul(backCosine).mul(this.sheetTransmittance).mul(1/Math.PI));
      return;
    }
    const pathLength = this.thickness.div(backCosine.max(.08));
    const absorption = exp(this.absorption.mul(pathLength.negate()));
    const fresnel = float(.04).add(float(1).sub(backCosine).pow(5).mul(.96));
    const availableEnergy = float(1).sub(diffuseColor.rgb).clamp(0, 1);
    const transmittance = absorption.mul(LEAF_DIFFUSE_SCATTER_FRACTION)
      .mul(float(1).sub(fresnel)).mul(availableEnergy);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(backCosine).mul(transmittance).mul(1 / Math.PI));
  }
}

/** Diffuse transmission for thin tissue, without a framebuffer transmission pass. */
export class ThinLeafMaterial extends MeshPhysicalNodeMaterial {
  static override get type() { return 'BiotaThinLeafMaterial'; }
  diffuseSheet=false;
  constructor(parameters: MeshPhysicalNodeMaterialParameters, public leafThicknessMetres = .00023, public leafKind:LeafKind='broadleaf') {
    super(parameters);
    this.name = `BIOTA thin leaf (${leafKind}, ${Math.round(leafThicknessMetres * 1e6)} micrometres)`;
  }
  override setupLightingModel() { return new ThinLeafLightingModel(this.leafThicknessMetres,this.leafKind,this.diffuseSheet); }
  override customProgramCacheKey() { return `${super.customProgramCacheKey()}:leaf=${this.leafKind}:${this.leafThicknessMetres}:${this.diffuseSheet}`; }
}
