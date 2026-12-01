import { MeshPhysicalNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import type { Node, NodeBuilder } from 'three/webgpu';
import type { LightingModelDirectInput } from 'three/src/nodes/core/LightingModel.js';
import type { MeshPhysicalNodeMaterialParameters } from 'three/src/materials/nodes/MeshPhysicalNodeMaterial.js';
import {
  cameraPosition, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraViewMatrix, cameraWorldMatrix,
  exp, float, Fn, getViewPosition, mix, normalView, normalWorld, positionViewDirection, positionWorld, refract,
  screenSize, screenUV, smoothstep, vec2, vec3, vec4,
  viewportDepthTexture, viewportTexture,
} from 'three/tsl';

/** Estimated homogeneous coastal-water coefficients, per metre. Not field measurements. */
export const WATER_EXTINCTION_PER_METRE = [.19, .074, .043] as const;
/** Scattering/extinction ratio; deliberately low for a readable shallow seabed. */
export const WATER_SCATTERING_ALBEDO = [.035, .12, .075] as const;
export const WATER_IOR = 1.333;

export function waterColumnOptics(pathMetres: number) {
  const distance = Math.max(0, pathMetres);
  const transmittance = WATER_EXTINCTION_PER_METRE.map(coefficient => Math.exp(-coefficient * distance));
  const scatterWeight = transmittance.map((transmitted, i) => (1 - transmitted) * WATER_SCATTERING_ALBEDO[i]);
  return {transmittance, scatterWeight};
}

class CoastalWaterLightingModel extends PhysicalLightingModel {
  private waterIrradiance: Node | null = null;
  constructor(private opticalPath: Node) { super(false, false, false, false, false, false); }

  private surfaceReflectance() {
    const f0 = ((WATER_IOR - 1) / (WATER_IOR + 1)) ** 2;
    return float(f0).add(normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(5).mul(1 - f0));
  }

  private transmittedBackdrop() {
    // Keep the material transmissive for render ordering, but replace the stock
    // blurred framebuffer lookup: its mip footprint mixes the boat into the sea.
    const opaque = viewportTexture(screenUV, float(0)), depth = viewportDepthTexture();
    return Fn(() => {
      const ray = refract(positionWorld.sub(cameraPosition).normalize(), normalWorld, 1 / WATER_IOR);
      const exit = positionWorld.add(ray.mul(this.opticalPath));
      const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(exit, 1)));
      const sampleUV = vec2(clip.x.div(clip.w).mul(.5).add(.5), clip.y.div(clip.w).mul(-.5).add(.5)).toVar();
      const pixel = sampleUV.mul(screenSize).sub(.5), base = pixel.floor(), fraction = pixel.fract();
      const sampledColor = vec3(0).toVar(), sampledWeight = float(0).toVar();
      const validUnderwater = (coordinate: Node, sampledDepth: Node) => {
        const viewPosition = getViewPosition(coordinate, sampledDepth, cameraProjectionMatrixInverse);
        const world = cameraWorldMatrix.mul(vec4(viewPosition, 1));
        return world.y.lessThan(positionWorld.y.add(.04))
          .and(sampledDepth.lessThan(.999999))
          .and(coordinate.x.greaterThanEqual(0)).and(coordinate.x.lessThanEqual(1))
          .and(coordinate.y.greaterThanEqual(0)).and(coordinate.y.lessThanEqual(1));
      };
      // Four independent LOD0 texel-centre taps retain bilinear reconstruction
      // without allowing an above-water tap to contaminate a valid neighbour.
      for (const x of [0, 1]) for (const y of [0, 1]) {
        const coordinate = base.add(vec2(x + .5, y + .5)).div(screenSize);
        const sampledDepth = depth.sample(coordinate).r;
        const bilinearWeight = (x ? fraction.x : fraction.x.oneMinus()).mul(y ? fraction.y : fraction.y.oneMinus());
        const weight = validUnderwater(coordinate, sampledDepth).select(bilinearWeight, 0);
        sampledColor.addAssign(opaque.sample(coordinate).rgb.mul(weight));
        sampledWeight.addAssign(weight);
      }
      const currentDepth = depth.sample(screenUV).r;
      const fallback = validUnderwater(screenUV, currentDepth).select(opaque.sample(screenUV).rgb, vec3(0));
      const validFraction = smoothstep(0, .35, sampledWeight);
      const source = mix(fallback, sampledColor.div(sampledWeight.max(.0001)), validFraction);
      const transmitted = source.mul(exp(vec3(...WATER_EXTINCTION_PER_METRE).mul(this.opticalPath.negate())));
      return vec4(transmitted.mul(this.surfaceReflectance().oneMinus()), 1);
    })();
  }

  override start(builder: NodeBuilder) {
    this.waterIrradiance = vec3(0).toVar('biotaWaterIrradiance');
    const context = builder.getContext() as {backdrop: Node; backdropAlpha: Node};
    context.backdrop = this.transmittedBackdrop(); context.backdropAlpha = float(1);
    super.start(builder);
  }
  override direct(input: LightingModelDirectInput, builder: NodeBuilder) {
    super.direct(input, builder);
    const upView = cameraViewMatrix.transformDirection(vec3(0, 1, 0));
    // Uses the renderer's shadowed sun/local light colour, never unshadowed glow.
    this.waterIrradiance!.addAssign(input.lightColor.mul(upView.dot(input.lightDirection).clamp(0, 1)));
  }
  override indirect(builder: NodeBuilder) {
    super.indirect(builder);
    const context = builder.getContext() as {irradiance: Node; iblIrradiance: Node};
    this.waterIrradiance!.addAssign(context.irradiance.add(context.iblIrradiance));
  }
  override finish(builder: NodeBuilder) {
    super.finish(builder);
    const extinction = exp(vec3(...WATER_EXTINCTION_PER_METRE).mul(this.opticalPath.negate()));
    const scattering = vec3(...WATER_SCATTERING_ALBEDO).mul(vec3(1).sub(extinction));
    // Homogeneous single-scattering approximation: incident irradiance is held
    // constant along the path. No phase-function or underwater shadow march yet.
    const inscattered = this.waterIrradiance!.mul(1 / Math.PI).mul(scattering).mul(this.surfaceReflectance().oneMinus());
    const context = builder.getContext() as {outgoingLight: Node};
    context.outgoingLight.addAssign(inscattered);
  }
}

export class CoastalWaterMaterial extends MeshPhysicalNodeMaterial {
  static override get type() { return 'BiotaCoastalWaterMaterial'; }
  volumePathNode: Node = float(1);
  constructor(parameters: MeshPhysicalNodeMaterialParameters) { super(parameters); }
  override setupLightingModel() { return new CoastalWaterLightingModel(this.volumePathNode); }
}
