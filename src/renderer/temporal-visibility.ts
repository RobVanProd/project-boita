import { Matrix4, type PerspectiveCamera } from 'three';
import type { Node, NodeMaterial, RenderTarget, TextureNode } from 'three/webgpu';
import { abs, clamp, float, Fn, getScreenPosition, getViewPosition, If, int, length, Loop, luminance, max, min, mix, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import type TRAANode from 'three/addons/tsl/display/TRAANode.js';

/** Reject the previous surface when a moving occluder uncovers stationary geometry. */
export function validateTemporalVisibility(temporal: TRAANode, camera: PerspectiveCamera, previousMotion: TextureNode) {
  // The pinned TRAA node owns these textures, matrices and the history write. Modify the
  // resolve itself so rejected samples never enter the history for the following frame.
  const pass = temporal as TRAANode & {
    _resolveMaterial: NodeMaterial;
    _historyRenderTarget: RenderTarget;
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
    // Keep Three r181's jitter, depth history and render-target lifecycle. The
    // resolve below uses its 3x3 color box and nearest-depth motion convention.
    const history = texture(pass._historyRenderTarget.texture);
    pass._resolveMaterial.colorNode = Fn(() => {
      const at = uv(), pixel = pass._invSize;
      const low = vec4(10000).toVar(), high = vec4(-10000).toVar();
      const nearest = float(1).toVar(), farthest = float(0).toVar();
      const nearestUV = at.toVar();
      const offsets = {start: int(-1), end: int(1), type: 'int', condition: '<='} as const;
      Loop(offsets, offsets, ({i: dy, j: dx}) => {
        const q = at.add(vec2(float(dx), float(dy)).mul(pixel)).toVar();
        const color = pass.beautyNode.sample(q).max(0).toVar();
        low.assign(min(low, color));
        high.assign(max(high, color));
        const z = pass.depthNode.sample(q).r.toVar();
        If(z.lessThan(nearest), () => {
          nearest.assign(z);
          nearestUV.assign(q);
        });
        farthest.assign(max(farthest, z));
      });
      const ndcToUV = vec2(.5,-.5);
      const nearestFlow = pass.velocityNode.sample(nearestUV).xy.mul(ndcToUV).toVar();
      const historyUV = at.sub(nearestFlow).toVar();
      const oldColor = clamp(history.sample(historyUV),low,high).toVar();
      const current = pass.beautyNode.sample(at).toVar();
      const here = getViewPosition(at,pass.depthNode.sample(at).r,pass._cameraProjectionMatrixInverse);
      const former = previousViewFromCurrent.mul(vec4(here,1)).xyz.toVar();
      const oldView = (q: Node) => getViewPosition(
        q, pass._previousDepthNode.sample(q).r, pass._previousCameraProjectionMatrixInverse,
      );
      const movement = length(former.sub(oldView(historyUV))).sub(1).clamp().toVar();
      const weight = max(movement.mul(.5),length(nearestFlow).mul(10)).min(1).mul(.25).add(.05).toVar();
      const edge = farthest.sub(nearest).greaterThan(.00001);
      const currentFlow = pass.velocityNode.sample(at).xy.mul(ndcToUV).toVar();
      const oldUV = at.sub(currentFlow).toVar();
      const oldPixel = oldUV.div(pixel).floor().clamp(vec2(0),vec2(1).div(pixel).sub(1));
      const formerFlow = previousMotion.load(oldPixel).xy.mul(ndcToUV);
      const flowChange = length(formerFlow.sub(currentFlow).div(pixel)).toVar();
      // A previous foreground sample in front of this stationary background only
      // invalidates history when their unjittered velocities actually separate.
      const worldSteady = length(oldUV.sub(getScreenPosition(former,previousProjection)).div(pixel)).lessThan(1.75);
      const revealed = oldView(oldUV).z.sub(former.z).greaterThan(max(.025,abs(former.z).mul(.003)));
      const changedSurface = movement.greaterThan(.5).and(edge.not());
      const exposedBackground = worldSteady.and(revealed).and(flowChange.greaterThan(.75));
      const reject = changedSurface.or(exposedBackground);

      // Radiance-weighted blending favors the dark sample irrespective of its
      // area. Where the two flows agree on a resolved depth edge, let changing
      // subpixel coverage accumulate with ordinary linear temporal weights.
      const linearEdge = edge.and(flowChange.lessThanEqual(.75));
      const opticalWeight = (c:Node) => luminance(c.rgb.div(max(c.r,c.g,c.b).add(1))).add(1).reciprocal();
      const sampleWeight = weight.mul(linearEdge.select(float(1),opticalWeight(current)));
      const retained = weight.oneMinus().mul(linearEdge.select(float(1),opticalWeight(oldColor)));
      const combined = mix(oldColor,current,sampleWeight.div(sampleWeight.add(retained).max(.00001)));
      return reject.select(current,combined);
    })();
    return output;
  };
}
