import { RIGID_SHADOW_LAYER } from './vehicle-shadows';
import { Matrix4, PerspectiveCamera, type Camera, type CoordinateSystem, type DirectionalLight } from 'three';
import type { CabinSunVisibility, ComparisonInputs } from './cabin-sun';
import { mix, vec4 } from 'three/tsl';
import type { Node, NodeBuilder, NodeFrame, WebGPURenderer } from 'three/webgpu';
import { CSMShadowNode, type CSMShadowNodeData } from 'three/addons/csm/CSMShadowNode.js';

type CSMInitContext = { camera: Camera; renderer: Pick<WebGPURenderer, 'coordinateSystem'> };

// r181.2 exposes no camera argument in CSMShadowNode's constructor. Its private
// initializer captures the shader builder's camera, which can be a fullscreen
// pass camera, then rebuilds that camera's projection. Keep this one pinned-API
// adapter here; the regression tests exercise the real upstream setup path.
const initializeCSM = (CSMShadowNode.prototype as CSMShadowNode & {
  _init(context: CSMInitContext): void;
})._init;

/** Cascades follow the scene camera without changing the temporal-AA camera. */
export class CameraBoundCSMShadowNode extends CSMShadowNode {
  readonly sceneCamera: PerspectiveCamera;
  cabinSun?: CabinSunVisibility;
  private readonly shadowCamera: PerspectiveCamera;
  private readonly previousProjection = new Matrix4();
  private shadowCoordinateSystem: CoordinateSystem;

  constructor(
    light: DirectionalLight, camera: PerspectiveCamera, data: CSMShadowNodeData = {},
    private readonly closeFilter?: (inputs: ComparisonInputs) => Node,
  ) {
    super(light, data);
    this.sceneCamera = camera;
    this.shadowCamera = camera.clone();
    this.shadowCoordinateSystem = camera.coordinateSystem;
  }

  override setup(builder: NodeBuilder) {
    if (this.closeFilter) {
      // Each driver material needs one close projection. Building a second full CSM
      // graph would also declare a second uniform array named cascades in r181.
      if (this.camera === null) this._init(builder);
      return (this as unknown as { _shadowNodes: Node[] })._shadowNodes[0];
    }
    const streetShadow = super.setup(builder) as Node;
    const cabin = this.cabinSun;
    if (!cabin || !cabin.includes(builder.object)) return streetShadow;
    return mix(streetShadow, vec4(cabin.node), cabin.weight);
  }

  private synchronizeCamera(): boolean {
    // Camera motion may occur after the atmosphere update. Read its current pose
    // at the shadow pass, including a parent transform if one is introduced.
    this.sceneCamera.updateWorldMatrix(true, false);
    this.shadowCamera.copy(this.sceneCamera, false);
    // compileAsync can build CSM before the renderer changes a default WebGL
    // camera to WebGPU depth conventions. Match the renderer even on that first
    // compile, and reapply after copy() on every frame without changing source.
    this.shadowCamera.coordinateSystem = this.shadowCoordinateSystem;
    // BIOTA reserves view offsets for TRAA's subpixel jitter. Construct shadow
    // bounds from the physical lens, never from the current jitter sample.
    // Only the private copy is changed; the source projection and inverse stay
    // untouched, including any jitter applied directly to those matrices.
    this.shadowCamera.view = null;
    this.shadowCamera.updateProjectionMatrix();
    const changed = !this.previousProjection.equals(this.shadowCamera.projectionMatrix);
    this.previousProjection.copy(this.shadowCamera.projectionMatrix);
    return changed;
  }

  // Called by the pinned upstream setup() method. Do not set this.camera in the
  // constructor: upstream uses its null value to decide whether to initialize.
  _init(builder: NodeBuilder): void {
    this.shadowCoordinateSystem = builder.renderer.coordinateSystem;
    this.synchronizeCamera();
    initializeCSM.call(this, { camera: this.shadowCamera, renderer: builder.renderer });
    for (const light of this.lights) light.shadow!.camera.layers.enable(RIGID_SHADOW_LAYER);
    if (this.closeFilter) {
      const shadow = this.lights[0].shadow!;
      // This projection resolves millimetres on the cabin. The street offsets
      // displaced leaf shadows and skipped measured near-hand occluders here.
      shadow.normalBias *= 0.1;
      shadow.bias *= 0.1;
      Object.assign(shadow, { filterNode: this.closeFilter });
    }
  }

  override updateFrustums(): void {
    this.synchronizeCamera();
    if (this.mainFrustum !== null) super.updateFrustums();
  }

  override updateBefore(frame: NodeFrame): void {
    const lensChanged = this.synchronizeCamera();
    if (lensChanged && this.mainFrustum !== null) super.updateFrustums();
    super.updateBefore(frame);
    this.cabinSun?.update(this.sceneCamera);
  }
}
