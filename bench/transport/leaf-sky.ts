import { Group, Mesh, Scene } from 'three';
import type { Node, NodeBuilder } from 'three/webgpu';
import { diffuseColor, exp, float, materialEnvIntensity, normalWorld, pmremTexture, positionWorld, vec3 } from 'three/tsl';
import type { CoastalIrradiance } from '../../src/atmosphere/irradiance';
import { LEAF_DIFFUSE_SCATTER_FRACTION, ThinLeafMaterial } from '../../src/vegetation/material';

// Cosine-weighted hemisphere integration of the unpolarized, Beer-attenuated
// single-pass BTDF already used by the direct-light model. The PMREM and field
// supply total irradiance, so this coefficient contains no radiance or albedo.
function hemisphericalTransmission(opticalDepth: Node) {
  let transmission: Node = vec3(0);
  const ordinates = [
    [.5 - Math.sqrt(3/5)/2, 5/18],
    [.5, 4/9],
    [.5 + Math.sqrt(3/5)/2, 5/18],
  ];
  for (const [cosine, weight] of ordinates) {
    const fresnel = .04 + .96 * (1 - cosine) ** 5;
    const energy = 2 * cosine * weight * (1 - fresnel) * LEAF_DIFFUSE_SCATTER_FRACTION;
    transmission = transmission.add(exp(opticalDepth.mul(-1/cosine)).mul(energy));
  }
  return transmission;
}

/** This material study is injected only in the private two-tree lab build. */
export function addBacksideIrradiance(scene: Scene, group: Group, field: CoastalIrradiance) {
  field.bind(group);
  const selected = new Set<ThinLeafMaterial>();
  for (const mesh of group.children) {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof ThinLeafMaterial)) continue;
    if (['broadleaf','fan-palm'].includes(mesh.material.leafKind)) selected.add(mesh.material);
  }
  if (selected.size !== 2) throw Error('Expected separate broadleaf and palm optics at this station');
  for (const leaf of selected) enableLeafBackside(scene,leaf,field);
}

const installed = new WeakSet<ThinLeafMaterial>();

/** Bind after the forward field so the two hemispheres receive separate visibility. */
export function enableLeafBackside(scene: Scene, leaf: ThinLeafMaterial, field: CoastalIrradiance) {
  if (installed.has(leaf)) return;
  if (!scene.environment || !field.available) throw Error('The canopy experiment requires the original sky PMREM and directional field.');
  const sky = scene.environment;
  const factory = leaf.setupLightingModel;
  leaf.setupLightingModel = function() {
    const model = factory.call(this);
    const normalFrontTransport = model.indirect;
    model.indirect = function(builder: NodeBuilder) {
      normalFrontTransport.call(this,builder);
      // Three's diffuse PMREM lookup is at roughness 1. It returns E / pi.
      const opposite = normalWorld.negate().toVar();
      const open = pmremTexture(sky,opposite,float(1)).rgb.mul(materialEnvIntensity);
      const {visibility,bounceIrradiance} = field.sampleNodes(positionWorld,opposite,true);
      const rearReturn = open.mul(visibility).add(bounceIrradiance.mul(1/Math.PI));
      const tissue = model as unknown as { thickness: Node; absorption: Node };
      // start() has evaluated exactly the production leaf's tissue thickness,
      // age pigment and current angular absorption coefficients for this pixel.
      const transmission = hemisphericalTransmission(tissue.thickness.mul(tissue.absorption))
        .mul(diffuseColor.rgb.oneMinus().clamp(0,1));
      const context=builder.getContext() as {reflectedLight:{indirectDiffuse:Node};ambientOcclusion:Node};
      context.reflectedLight.indirectDiffuse.addAssign(rearReturn.mul(transmission).mul(context.ambientOcclusion));
    };
    return model;
  };
  const program = leaf.customProgramCacheKey.bind(leaf);
  leaf.customProgramCacheKey = ()=>program()+':lab-leaf-backside';
  leaf.needsUpdate = true;
  installed.add(leaf);
}
