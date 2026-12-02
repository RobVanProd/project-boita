import {
  Camera,
  DirectionalLight,
  LinearFilter,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Vector3,
  type DepthTexture,
  type DirectionalLightShadow,
} from 'three';
import {
  float,
  ivec2,
  lightTargetDirection,
  normalFlat,
  renderGroup,
  texture,
  textureLoad,
  uniform,
  vec2,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CameraBoundCSMShadowNode } from './shadow-camera';

export type ComparisonInputs = {
  depthTexture: DepthTexture;
  shadowCoord: Node;
  shadow: DirectionalLightShadow;
  depthLayer: Node;
};
/** The stored depth is the first surface seen by the light. Compare at the
 * receiver plane, then integrate the finite solar disk over distant blockers.
 * Nearby contact uses the same texels with its own subpixel coverage. */
function filteredCabinDepth(
  { depthTexture, shadowCoord, shadow }: ComparisonInputs,
  sun: DirectionalLight,
) {
  depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
  const mapSize = vec2(shadow.mapSize.x, shadow.mapSize.y);
  const uv = shadowCoord.xy.mul(mapSize).sub(0.5).toVar();
  const uvX = uv.dFdx().toVar(),
    uvY = uv.dFdy().toVar();
  const zX = shadowCoord.z.dFdx(),
    zY = shadowCoord.z.dFdy();
  const det = uvX.x.mul(uvY.y).sub(uvX.y.mul(uvY.x)).toVar();
  const slope = vec2(zX.mul(uvY.y).sub(zY.mul(uvX.y)), zY.mul(uvX.x).sub(zX.mul(uvY.x)))
    .div(det.abs().max(1e-8))
    .mul(det.sign())
    .toVar();
  const camera = shadow.camera;
  const width = uniform(1)
    .setGroup(renderGroup)
    .onRenderUpdate(() => camera.right - camera.left);
  const range = camera.far - camera.near;
  // Positive gaps are an occluder in front of this receiver, in metres.
  const gapAt = (at: Node) => {
    const cell = at.add(0.5).floor().toVar();
    const address = ivec2(cell.clamp(vec2(0), mapSize.sub(1)));
    const depth = textureLoad(depthTexture, address).r;
    const surface = shadowCoord.z.add(cell.sub(uv).dot(slope).clamp(-0.0002, 0.0002));
    return surface.sub(depth).mul(range);
  };
  const centerGap = gapAt(uv).toVar(),
    anchor = uv.floor().toVar(),
    phase = uv.sub(anchor).toVar();
  // A blocker within 18 cm casts a solar penumbra under 0.84 mm wide in radius.
  // A canopy ten metres away covers roughly eight of the close projection's texels.
  const contactRange = 0.18;
  let blockerDistanceSum: Node = float(0),
    blockerWeight: Node = float(0),
    contact: Node = float(0);
  for (const [ox, oy] of [
    [0, 0],
    [-4, -4],
    [-4, 4],
    [4, -4],
    [4, 4],
  ]) {
    for (let y = 0; y <= 1; y++)
      for (let x = 0; x <= 1; x++) {
        const cell = anchor.add(vec2(ox + x, oy + y));
        const gap = gapAt(cell).toVar();
        const weight = (x ? phase.x : phase.x.oneMinus()).mul(y ? phase.y : phase.y.oneMinus());
        const far = gap.smoothstep(contactRange, 0.3).mul(weight).toVar();
        blockerDistanceSum = blockerDistanceSum.add(gap.clamp(0, 20).mul(far));
        blockerWeight = blockerWeight.add(far);
        if (!ox && !oy)
          contact = contact.add(gap.greaterThan(0).and(gap.lessThan(contactRange)).select(weight, 0));
      }
  }
  const nearShadow = normalFlat
    .dot(lightTargetDirection(sun))
    .lessThan(0)
    .and(centerGap.greaterThan(0))
    .and(centerGap.lessThan(contactRange))
    .select(1, contact)
    .toVar();
  const radius = blockerDistanceSum
    .div(blockerWeight.max(0.001))
    .mul(Math.tan((0.266 * Math.PI) / 180))
    .mul(mapSize.x)
    .div(width)
    .min(12)
    .toVar();
  // Bilinear depth comparisons integrate the 0.266-degree source.
  let clear: Node = float(0);
  for (let i = 0; i < 32; i++) {
    const angle = i * 2.39996323,
      unit = Math.sqrt((i + 0.5) / 32);
    const offset = vec2(Math.cos(angle) * unit, Math.sin(angle) * unit).mul(radius);
    const address = uv.add(offset).add(0.5).div(mapSize);
    const receiver = shadowCoord.z
      .add(offset.dot(slope).clamp(-0.0002, 0.0002))
      .sub(contactRange / range);
    clear = clear.add(texture(depthTexture, address).compare(receiver));
  }
  return clear.div(32).mul(nearShadow.oneMinus());
}

/** Driver materials retain the street shadow outside close viewing distance. */
export class CabinSunVisibility {
  readonly weight = uniform(0);
  readonly node: CameraBoundCSMShadowNode;
  private readonly receivers = new WeakSet<Object3D>();
  private readonly center = new Vector3();
  private readonly eye = new Vector3();

  constructor(
    private readonly vehicle: Object3D,
    sun: DirectionalLight,
    camera: PerspectiveCamera,
  ) {
    // Match the eight-metre first split measured against posed sun rays.
    // Street materials still use all three original cascades.
    this.node = new CameraBoundCSMShadowNode(
      sun,
      camera,
      { cascades: 1, maxFar: 8 + camera.near, mode: 'uniform', lightMargin: 100 },
      (inputs) => filteredCabinDepth(inputs, sun),
    );
    this.node.fade = true;
    vehicle.traverse((receiver) => {
      if (!(receiver instanceof Mesh) || Array.isArray(receiver.material)) return;
      // The scan, hair and clothing are batched separately. The imported vehicle
      // labels its seats, door interiors, controls and instrument housing Interior*.
      let ancestor: Object3D | null = receiver;
      while (ancestor && ancestor !== vehicle) {
        if (
          ancestor.userData.assetId === 'lee-perry-smith-head' ||
          ancestor.userData.assetId === 'driver-mannequin'
        ) {
          this.receivers.add(receiver);
          return;
        }
        ancestor = ancestor.parent;
      }
      if (/^driver-/.test(receiver.material.name) || /^Interior|Gasket/i.test(receiver.name)) {
        this.receivers.add(receiver);
      }
    });
  }

  get light() {
    return this.node.lights[0];
  }
  includes(receiver: Object3D) {
    return this.receivers.has(receiver);
  }

  update(camera: Camera) {
    this.vehicle.getWorldPosition(this.center);
    this.center.y += 1.2;
    camera.getWorldPosition(this.eye);
    this.weight.value = Math.min(1, Math.max(0, (7 - this.eye.distanceTo(this.center)) / 2));
    if (this.light?.shadow) this.light.shadow.autoUpdate = this.weight.value > 0;
  }
}
