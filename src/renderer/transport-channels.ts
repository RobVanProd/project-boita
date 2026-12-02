import { MeshStandardNodeMaterial, type Node, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { clearcoat, clearcoatNormalView, diffuseColor, F_Schlick, float, luminance, normalWorld, positionViewDirection, property, sheen, vec3, vec4 } from 'three/tsl';
import type PhysicalLightingModel from 'three/src/nodes/functions/PhysicalLightingModel.js';
import type { LightingModelReflectedLight } from 'three/src/nodes/core/LightingModel.js';

export const baseAlbedo = property('vec3','BiotaBaseAlbedo');
export const diffuseResponse = property('vec3','BiotaDiffuseResponse');
export const diffuseIncidentReturn = property('vec3','BiotaDiffuseReturn');
export const localDiffuse = property('vec3','BiotaIndirectDiffuse');
const replaceableDiffuse = property('vec3','BiotaReplaceableIndirect');
const receiverWeights = new WeakMap<MeshStandardNodeMaterial, Node>();

/** Applies only to the two receiver terms in SSGI. The material still contributes
 * its full outgoing radiance to other surfaces and to the lighting diagnostics. */
export function setScreenDiffuseReplacement(material:MeshStandardNodeMaterial, weight:Node) {
  receiverWeights.set(material,weight);
  material.needsUpdate=true;
}

export const directLight = property('vec3','BiotaDirect');
export const reflectedEnvironment = property('vec3','BiotaReflections');
export const pbrCoverage = property('float','BiotaPbrCoverage');

/** Observe r181's evaluated BRDF, including the weather uniforms and leaf transmission.
 * This decorates the renderer conversion, so animated source materials retain identity. */
export function installTransportChannels(renderer:WebGPURenderer) {
  const original = renderer.library.fromMaterial;
  const installed = new WeakSet<object>();
  renderer.library.fromMaterial = function(source) {
    const material = original.call(this,source);
    if (!(material instanceof MeshStandardNodeMaterial) || installed.has(material)) return material;
    installed.add(material);
    const setupObserver=material.setupObserver;
    material.setupObserver=function(builder:NodeBuilder){
      const observer=setupObserver.call(this,builder);
      // A converted MeshStandardMaterial otherwise refreshes only the first
      // object sharing a shader. Diagnostic mode is a render-wide uniform.
      if(builder.renderer.getMRT()?.name==='Biota surface inspection')observer.hasNode=true;
      return observer;
    };
    const variants = material.setupVariants;
    material.setupVariants = function(builder:NodeBuilder) {
      // r181 may first build the mapped normal inside the nearest CSM branch.
      // Farther cascades and IBL also read it. Evaluate it before branching so
      // every fragment has its own complete tangent frame and shading normal.
      normalWorld.toStack();
      baseAlbedo.assign(diffuseColor.rgb);
      variants.call(this,builder);
      diffuseResponse.assign(diffuseColor.rgb);
      pbrCoverage.assign(1);
    };
    const makeModel = material.setupLightingModel;
    material.setupLightingModel = function() {
      const model = makeModel.call(this) as PhysicalLightingModel;
      const finish = model.finish;
      model.finish = function(builder:NodeBuilder) {
        finish.call(this,builder);
        const {reflectedLight:r,backdrop,backdropAlpha} = builder.getContext() as {
          reflectedLight:LightingModelReflectedLight;backdrop?:Node;backdropAlpha?:Node;
        };
        // LightsNode mixes away Lambertian energy when the backdrop supplies
        // transmission. SSGI may only replace the surviving surface diffuse.
        const diffuseWeight=backdrop?(backdropAlpha?backdropAlpha.oneMinus():float(0)):float(1);
        if(backdrop)diffuseResponse.mulAssign(diffuseWeight);
        let baseScale:Node=float(1), coatDirect:Node=vec3(0), coatIndirect:Node=vec3(0);
        if (model.clearcoat && model.clearcoatSpecularDirect && model.clearcoatSpecularIndirect) {
          const f=F_Schlick({f0:vec3(.04), f90:float(1), dotVH:clearcoatNormalView.dot(positionViewDirection).clamp()});
          baseScale=clearcoat.mul(f).oneMinus();
          coatDirect=model.clearcoatSpecularDirect.mul(clearcoat);
          coatIndirect=model.clearcoatSpecularIndirect.mul(clearcoat);
        }
        const sheenScale=model.sheen ? sheen.r.max(sheen.g).max(sheen.b).mul(.157).oneMinus() : float(1);
        directLight.assign(r.directDiffuse.mul(diffuseWeight).add(r.directSpecular).mul(baseScale).add(coatDirect).mul(sheenScale));
        reflectedEnvironment.assign(r.indirectSpecular.mul(baseScale).add(coatIndirect).mul(sheenScale));
        if(model.sheen && model.sheenSpecularDirect && model.sheenSpecularIndirect){
          directLight.addAssign(model.sheenSpecularDirect);
          reflectedEnvironment.addAssign(model.sheenSpecularIndirect);
        }
        localDiffuse.assign(r.indirectDiffuse.mul(diffuseWeight).mul(baseScale).mul(sheenScale));
        const screenWeight=receiverWeights.get(material);
        if(screenWeight)diffuseResponse.mulAssign(screenWeight);
        replaceableDiffuse.assign(screenWeight ? localDiffuse.mul(screenWeight) : localDiffuse);
        diffuseIncidentReturn.assign(r.directDiffuse.add(r.indirectDiffuse).mul(diffuseWeight).mul(baseScale).mul(sheenScale));
      };
      return model;
    };
    return material;
  };
  return ()=>{renderer.library.fromMaterial=original;};
}

/** Alpha weights outgoing diffuse energy at each screen donor. This discards sky
 * and mirror returns and keeps the existing four RGBA16F attachments within 32 B/px. */
export function transportAttachment(beauty:Node) {
  return vec4(replaceableDiffuse,luminance(diffuseIncidentReturn).div(luminance(beauty.rgb).max(.00001)).clamp());
}
