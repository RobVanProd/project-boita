import {
  Camera,
  DirectionalLight,
  LinearFilter,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Vector3,
  type DepthTexture,
} from 'three';
import { PCFShadowFilter, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CameraBoundCSMShadowNode } from './shadow-camera';

export type ComparisonInputs = {
  depthTexture: DepthTexture;
  shadowCoord: Node;
  shadow: object;
  depthLayer: Node;
};
const comparisonKernel = PCFShadowFilter as unknown as (inputs: ComparisonInputs) => Node;
// r181 passes these four comparison inputs together although its declaration is positional.
function filteredCabinDepth(inputs: ComparisonInputs) {
  inputs.depthTexture.minFilter = inputs.depthTexture.magFilter = LinearFilter;
  return comparisonKernel(inputs);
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
      filteredCabinDepth,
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
