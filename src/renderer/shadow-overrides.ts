import type { Material } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

type ShadowOverride = Material & { isShadowPassMaterial?: boolean };
type ShadowCaster = Material & {
  transmission?: number; transmissionNode?: unknown; backdropNode?: unknown;
  castShadowNode?: unknown;
};

/** Keep solid and alpha-tested draws on stable r181 shadow material versions. */
export function separateCutoutShadows(renderer: WebGPURenderer): () => void {
  const original = renderer.renderObject;
  const cutouts = new Map<ShadowOverride, ShadowOverride>();
  const customCutouts = new Map<ShadowOverride, ShadowOverride>();
  renderer.renderObject = (object, scene, camera, geometry, material, ...rest) => {
    const shadow = scene.overrideMaterial as ShadowOverride | null;
    if (!shadow?.isShadowPassMaterial || material.alphaTest <= 0) {
      return original.call(renderer, object, scene, camera, geometry, material, ...rest);
    }

    // r181 copies each caster's alphaTest onto one shared override. Crossing
    // zero bumps its version and rehashes every other caster in that cascade.
    // Leave Three in charge of the node graph, side, cutoff and depth writes.
    const caster = material as ShadowCaster;
    const opaqueCoverage = !caster.transparent && (caster.transmission ?? 0) <= 0
      && !caster.transmissionNode && !caster.backdropNode && !caster.castShadowNode;
    const variants = opaqueCoverage ? cutouts : customCutouts;
    let cutout = variants.get(shadow);
    if (!cutout) {
      cutout = shadow.clone();
      cutout.isShadowPassMaterial = true;
      if (opaqueCoverage) {
        // r181 assigns a chain of nullable node expressions to transparent.
        // NodeBuilder.isOpaque() tests strict false. A null leaves fractional
        // texel alpha in the shadow color after the depth cutoff already passed,
        // then ShadowNode multiplies PCF darkness by that alpha a second time.
        // This variant only receives opaque cutouts. Keep the flag boolean, so
        // Three runs its own opaque-output branch after the ordinary discard.
        let transparent = false;
        Object.defineProperty(cutout, 'transparent', {
          configurable: true, enumerable: true,
          get: () => transparent,
          set(value: unknown) { transparent = Boolean(value); },
        });
      }
      variants.set(shadow, cutout);
    }
    scene.overrideMaterial = cutout;
    try {
      return original.call(renderer, object, scene, camera, geometry, material, ...rest);
    } finally {
      scene.overrideMaterial = shadow;
    }
  };
  return () => {
    renderer.renderObject = original;
    for (const variants of [cutouts, customCutouts]) {
      for (const material of variants.values()) material.dispose();
      variants.clear();
    }
  };
}
