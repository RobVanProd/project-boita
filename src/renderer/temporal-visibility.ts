import { Matrix4, type PerspectiveCamera } from 'three';
import type { Node, NodeMaterial, TextureNode } from 'three/webgpu';
import { abs, Fn, getScreenPosition, getViewPosition, length, max, uniform, uv, vec2, vec4 } from 'three/tsl';
import type TRAANode from 'three/addons/tsl/display/TRAANode.js';

/** Reject the previous surface when a moving occluder uncovers stationary geometry. */
export function validateTemporalVisibility(temporal: TRAANode, camera: PerspectiveCamera) {
  // The pinned TRAA node owns these textures, matrices and the history write. Modify the
  // resolve itself so rejected samples never enter the history for the following frame.
  const pass = temporal as TRAANode & {
    _resolveMaterial: NodeMaterial;
    _invSize: Node;
    _previousDepthNode: TextureNode;
    _cameraProjectionMatrixInverse: Node;
    _previousCameraProjectionMatrixInverse: Node;
  };
  const previousViewFromCurrent = uniform(new Matrix4());
  const previousProjection = uniform(new Matrix4());
  const previousView = new Matrix4();
  const projection = new Matrix4();
  let initialized = false;
  const update = pass.updateBefore.bind(pass);
  pass.updateBefore = frame => {
    if (!initialized) {
      previousView.copy(camera.matrixWorldInverse);
      projection.copy(camera.projectionMatrix);
      initialized = true;
    }
    previousViewFromCurrent.value.multiplyMatrices(previousView, camera.matrixWorld);
    previousProjection.value.copy(projection);
    previousView.copy(camera.matrixWorldInverse);
    projection.copy(camera.projectionMatrix);
    return update(frame);
  };
  const setup = pass.setup.bind(pass);
  pass.setup = builder => {
    const output = setup(builder);
    const filtered = pass._resolveMaterial.colorNode!;
    pass._resolveMaterial.colorNode = Fn(() => {
      const at = uv();
      const view = getViewPosition(at, pass.depthNode.sample(at).r, pass._cameraProjectionMatrixInverse);
      const former = previousViewFromCurrent.mul(vec4(view, 1)).xyz.toVar();
      const oldUV = at.sub(pass.velocityNode.sample(at).xy.mul(vec2(.5, -.5))).toVar();
      const stationaryUV = getScreenPosition(former, previousProjection);
      // Allow the two jittered projections and half-texel reconstruction error. A surface
      // whose motion differs from the static-camera prediction keeps native TRAA behavior.
      const stationary = length(oldUV.sub(stationaryUV).div(pass._invSize)).lessThan(1.75);
      const previousZ = getViewPosition(oldUV, pass._previousDepthNode.sample(oldUV).r, pass._previousCameraProjectionMatrixInverse).z;
      const tolerance = max(.025, abs(former.z).mul(.003));
      const occluded = stationary.and(previousZ.sub(former.z).greaterThan(tolerance));
      return occluded.select(pass.beautyNode.sample(at), filtered);
    })();
    return output;
  };
}
