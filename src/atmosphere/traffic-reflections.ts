import {
  Box3,
  Frustum,
  DirectionalLight,
  Group,
  HalfFloatType,
  HemisphereLight,
  LinearMipMapLinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  SkinnedMesh,
  Vector2,
  Vector3,
} from 'three';
import Color4 from 'three/src/renderers/common/Color4.js';
import { BundleGroup, MeshStandardNodeMaterial, type Node, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import {
  cameraPosition,
  float,
  Fn,
  If,
  mix,
  mrt,
  normalWorld,
  output,
  positionWorld,
  reflect,
  roughness,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Atmosphere } from './environment';
import { createTrafficReflectionDonor } from './traffic-reflection-donor';

type StandardReceiver = (MeshStandardNodeMaterial | MeshStandardMaterial) & {
  setupLightingModel?: MeshStandardNodeMaterial['setupLightingModel'];
};

/** Planar specular return from the actual traffic geometry. The
 * authored road ribbon lies on one plane. Its materials still evaluate the
 * dielectric BRDF and their scan-derived normal and roughness. */
export class TrafficReflections {
  private readonly donors = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly mirrorVP = uniform(new Matrix4());
  private readonly matrix = new Matrix4();
  private readonly enable = uniform(0);
  private readonly size = uniform(new Vector2());
  private readonly actual = new Map<Mesh, { shell: Mesh; parents: Group[]; bundle?: BundleGroup; submitted?: boolean }>();
  private readonly bundleOwners = new Map<Group, BundleGroup>();
  private readonly dirtyBundles = new Set<BundleGroup>();
  private readonly mirrorFrustum = new Frustum();
  private readonly names = new Set<string>();
  private readonly roadCells: Box3[];
  private readonly releaseMaterials: (() => void)[] = [];
  private readonly frustum = new Frustum();
  private donorSubset: Group | null = null;
  private subsetMeshes: Mesh[] = [];
  private lastTime = -Infinity;
  private lastView = new Matrix4();
  private lastProjection = new Matrix4();
  private lastWidth = 0;
  private lastHeight = 0;

  private readonly drawSize = new Vector2();
  private readonly clearColor = new Color4();
  private readonly up = new Vector3(0, 1, 0);
  private readonly targetPosition = new Vector3();
  private readonly eye = new Vector3();
  private readonly key = new DirectionalLight();
  private readonly hemisphere = new HemisphereLight();
  private readonly target: RenderTarget;
  private readonly roadHeight: number;
  private readonly mrt;
  private readonly returnNode: (original: Node) => Node;
  constructor(
    private renderer: WebGPURenderer,
    private scene: Scene,
    roads: Group,
    private cars: Group,
    private air: Atmosphere,
    private resolutionScale = 0.5,
    private forceRefresh = false,
  ) {
    const materials = new Set<StandardReceiver>();
    let h: number | undefined;
    const cells = new Map<string, Box3>();
    const triangle = [new Vector3(), new Vector3(), new Vector3()];
    roads.updateMatrixWorld(true);
    roads.traverse((o) => {
      if (
        !(o instanceof Mesh) ||
        Array.isArray(o.material) ||
        !['travel-worn-road-asphalt', 'service-yard-aerial-asphalt', 'forecourt-corner-asphalt'].includes(
          o.material.name,
        )
      )
        return;
      const pos = o.geometry.attributes.position;
      if (pos) {
        const indices = o.geometry.index;
        const count = indices?.count ?? pos.count;
        for (let i = 0; i < count; i += 3) {
          for (let j = 0; j < 3; j++)
            triangle[j]
              .fromBufferAttribute(pos, indices ? indices.getX(i + j) : i + j)
              .applyMatrix4(o.matrixWorld);
          // The yard has triangles spanning more than one 20m cell. Expand
          // each centroid bin by the entire triangle so an interior road
          // polygon cannot disappear from the culling bounds.
          const x = triangle[0].x + triangle[1].x + triangle[2].x,
            z = triangle[0].z + triangle[1].z + triangle[2].z;
          const id = Math.floor(x / 60) + ',' + Math.floor(z / 60);
          let box = cells.get(id);
          if (!box) {
            box = new Box3();
            cells.set(id, box);
          }
          for (const point of triangle) box.expandByPoint(point);
        }
        if (o.material.name === 'service-yard-aerial-asphalt' && count >= 3) h = triangle[0].y;
      }
      if (o.material instanceof MeshStandardNodeMaterial || o.material instanceof MeshStandardMaterial)
        materials.add(o.material);
    });
    // Matching asphalt can be an ordinary MeshStandardMaterial in historical
    // or alternate surface sets. The renderer copies this hook at conversion
    // time. Scenes with no planar pavement avoid the capture entirely.
    this.roadHeight = h ?? 0;
    this.roadCells = h !== undefined && materials.size ? [...cells.values()] : [];
    // Half-float radiance is premultiplied by coverage against a transparent
    // black background. A second filtered attachment stores the actual hit
    // position and coverage for the normal-map offset and GGX footprint.
    this.target = new RenderTarget(8, 8, {
      type: HalfFloatType,
      count: 2,
      generateMipmaps: true,
      minFilter: LinearMipMapLinearFilter,
    });
    this.target.textures[0].name = 'output';
    this.target.textures[1].name = 'trafficHit';
    for (const t of this.target.textures) {
      t.generateMipmaps = true;
      t.minFilter = LinearMipMapLinearFilter;
    }
    // r181 WebGPU clears every secondary MRT to (0,0,0,1). Store empty-space
    // fraction in alpha so filtering the attachment preserves true hit coverage.
    this.mrt = mrt({ output, trafficHit: vec4(positionWorld, 0) });
    this.mrt.name = 'Reflected vehicles';
    const project = (w: Node) => {
      const p = this.mirrorVP.mul(vec4(w, 1));
      return vec2(p.x.div(p.w).mul(0.5).add(0.5), p.y.div(p.w).mul(-0.5).add(0.5));
    };
    this.returnNode = (original: Node) =>
      Fn(() => {
        const result = original.toVar();
        const eyeRay = positionWorld.sub(cameraPosition).normalize();
        const mirrorRay = reflect(eyeRay, normalWorld).toVar();
        If(this.enable.greaterThan(0), () => {
          const base = project(positionWorld).toVar();
          const directSample = texture(this.target.textures[1], base).level(float(0)).toVar();
          const nearbySample = texture(this.target.textures[1], base).level(float(3)).toVar();
          const directHit = vec4(directSample.xyz, directSample.a.oneMinus());
          const near = vec4(nearbySample.xyz, nearbySample.a.oneMinus());
          // A rough reflection can still see the vehicle outside the narrow
          // seed footprint. Blend premultiplied hit positions and coverage.
          const wideSample = texture(this.target.textures[1], base).level(float(5)).toVar();
          const wide = vec4(wideSample.xyz, wideSample.a.oneMinus());
          const neighborhood = mix(wide, near, near.a.smoothstep(0.01, 0.16));
          const hit = mix(neighborhood, directHit, directHit.a).toVar();
          const distance = hit.xyz.div(hit.a.max(0.0001)).sub(positionWorld).length().toVar();
          const point = positionWorld.add(mirrorRay.mul(distance));
          const uv = project(point).toVar();
          // GGX alpha=r^2 is the median microfacet slope. A slope delta tilts
          // the reflected ray twice as far. Project that angular width at the
          // measured reflecting-object distance into the capture's texels.
          const spread = roughness.mul(roughness).mul(2).mul(distance);
          const dx = project(point.add(vec3(spread, 0, 0)))
            .sub(uv)
            .mul(this.size)
            .length();
          const dz = project(point.add(vec3(0, 0, spread)))
            .sub(uv)
            .mul(this.size)
            .length();
          const dy = project(point.add(vec3(0, spread, 0)))
            .sub(uv)
            .mul(this.size)
            .length();
          const lod = dx.max(dy).max(dz).max(1).log2();
          const sample = texture(this.target.textures[0], uv.clamp(0, 1)).level(lod).toVar();
          const valid = uv.x
            .greaterThanEqual(0)
            .and(uv.x.lessThanEqual(1))
            .and(uv.y.greaterThanEqual(0))
            .and(uv.y.lessThanEqual(1))
            .and(hit.a.greaterThan(0.001));
          const reflected = sample.rgb.add(original.mul(sample.a.oneMinus()));
          // Low coverage gives an uncertain distance estimate. Reintroduce the
          // environment continuously instead of ending the reflection in a step.
          const confidence = hit.a.smoothstep(0.001, 0.06);
          result.assign(valid.select(mix(original, reflected, confidence), original));
        });
        return result;
      })();
    for (const m of materials) {
      const factory = m.setupLightingModel,
        owner = this;
      const wrapped = function (this: MeshStandardNodeMaterial) {
        const create =
          factory ??
          (Object.getPrototypeOf(this)
            .setupLightingModel as MeshStandardNodeMaterial['setupLightingModel']);
        const model = create.call(this),
          indirect = model.indirect;
        model.indirect = function (builder: NodeBuilder) {
          const { radiance } = builder.getContext() as { radiance: Node };
          radiance.assign(owner.returnNode(radiance));
          indirect.call(this, builder);
        };
        return model;
      };
      m.setupLightingModel = wrapped;
      this.releaseMaterials.push(() => {
        if (m.setupLightingModel !== wrapped) return;
        if (factory) m.setupLightingModel = factory;
        else delete m.setupLightingModel;
        m.needsUpdate = true;
      });
      m.needsUpdate = true;
    }
    this.trackVehicle(cars);
    this.donors.add(this.key, this.key.target, this.hemisphere);
  }
  /** Include a vehicle fitted after the street's reflection pass was built. */
  trackVehicle(root:Group) {
    const added:Mesh[]=[];
    root.traverse((o) => {
      if (
        !(o instanceof Mesh) || this.actual.has(o) ||
        Array.isArray(o.material) ||
        o.material.transparent ||
        !o.material.visible ||
        /shadow|underbody.contact|contact.occlusion/i.test(o.name) ||
        o.material.colorWrite === false ||
        (o.layers.mask & 1) === 0
      )
        return;
      const shell = createTrafficReflectionDonor(o);
      const parents: Group[] = [];
      for (let p = o.parent; p && p !== this.cars; p = p.parent) parents.push(p as Group);
      this.names.add(o.material.name);
      added.push(o);
      const owner = parents.at(-1);
      let bundle: BundleGroup | undefined;
      if (owner && root === this.cars && !(o instanceof SkinnedMesh) && !o.morphTargetInfluences?.length &&
          !o.material.transmission && !o.material.transmissionNode) {
        bundle = this.bundleOwners.get(owner);
        if (!bundle) {
          bundle = new BundleGroup();
          // A recorded draw can reuse its binding commands while Three still
          // updates vehicle transforms, lighting uniforms and animated materials.
          bundle.static = false;
          this.bundleOwners.set(owner, bundle);
          this.donors.add(bundle);
        }
      }
      this.actual.set(o, {shell, parents, bundle});
      (bundle ?? this.donors).add(shell);
    });
    this.lastTime=-Infinity;
    return ()=>{
      for(const mesh of added){
        const entry=this.actual.get(mesh);
        if (entry) {
          entry.shell.removeFromParent();
          if (entry.bundle) entry.bundle.needsUpdate = true;
        }
        this.actual.delete(mesh);
      }
      this.names.clear();
      for(const {shell} of this.actual.values())if(!Array.isArray(shell.material))this.names.add(shell.material.name);
      this.lastTime=-Infinity;
    };
  }
  /** Frozen tour preparation uses the original donor materials and render target. */
  prepareTraffic(camera:PerspectiveCamera, models:ReadonlySet<Mesh>) {
    if(this.air.state.weather !== 'wet') return;
    const culled:Mesh[]=[];
    try {
      for(const [source,{shell}] of this.actual) {
        if(models.has(source) && shell.frustumCulled) {
          culled.push(shell);
          shell.frustumCulled=false;
        }
      }
      this.lastTime=-Infinity;
      this.prepare(camera);
    } finally {
      for(const shell of culled) shell.frustumCulled=true;
      this.lastTime=-Infinity;
    }
  }
  setDonorSubset(group: Group | null) {
    if (group === this.donorSubset) return;
    for (const m of this.subsetMeshes) this.donors.remove(m);
    this.subsetMeshes = [];
    this.donorSubset = group;
    this.lastTime = -Infinity;
    group?.updateMatrixWorld(true);
    group?.traverseVisible((o) => {
      if (
        !(o instanceof Mesh) ||
        Array.isArray(o.material) ||
        o.material.transparent ||
        !this.names.has(o.userData.sourceMaterial ?? o.material.name)
      )
        return;
      const m = createTrafficReflectionDonor(o);
      m.matrix.copy(o.matrixWorld);
      this.subsetMeshes.push(m);
      this.donors.add(m);
    });
  }
  dispose() {
    this.releaseMaterials.forEach((restore) => restore());
    this.target.dispose();
    this.actual.clear();
    this.bundleOwners.clear();
    this.dirtyBundles.clear();
    this.subsetMeshes = [];
    this.donors.clear();
  }
  prepare(camera: PerspectiveCamera) {
    const active = this.air.state.weather === 'wet' && this.air.state.wetness > 1 / 255;
    this.enable.value = active ? 1 : 0;
    if (!active) return;
    const r = this.renderer;
    camera.updateMatrixWorld(true);
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix, camera.coordinateSystem);
    if (!this.roadCells.some((box) => this.frustum.intersectsBox(box))) {
      this.enable.value = 0;
      return;
    }
    r.getDrawingBufferSize(this.drawSize);
    const width = Math.max(8, Math.ceil(this.drawSize.x * this.resolutionScale)),
      height = Math.max(8, Math.ceil(this.drawSize.y * this.resolutionScale));
    const environmentChanged = this.donors.environment !== this.scene.environment;
    const sizeChanged = width !== this.lastWidth || height !== this.lastHeight;
    if (
      !environmentChanged && !this.forceRefresh &&
      this.lastTime === this.air.state.time &&
      this.lastView.equals(camera.matrixWorld) &&
      this.lastProjection.equals(camera.projectionMatrix) &&
      width === this.lastWidth &&
      height === this.lastHeight
    )
      return;
    this.lastTime = this.air.state.time;
    this.lastView.copy(camera.matrixWorld);
    this.lastProjection.copy(camera.projectionMatrix);
    this.lastWidth = width;
    this.lastHeight = height;
    this.target.setSize(width, height);
    this.size.value.set(width, height);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.targetPosition.set(0, 0, -1).transformDirection(camera.matrixWorld);
    // Reflection reverses handedness. The projective texture coordinates use
    // this same virtual camera, including its reversed horizontal basis.
    this.camera.position.copy(this.eye);
    this.camera.position.y = 2 * this.roadHeight - this.eye.y;
    this.targetPosition.reflect(this.up).add(this.camera.position);
    this.camera.up.set(0, 1, 0).transformDirection(camera.matrixWorld).reflect(this.up);
    this.camera.lookAt(this.targetPosition);
    // Keep the copied jittered lens on the very first mirror render as well.
    this.camera.coordinateSystem = camera.coordinateSystem;
    this.camera.near = camera.near;
    this.camera.far = camera.far;
    this.camera.projectionMatrix.copy(camera.projectionMatrix);
    this.camera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.camera.updateMatrixWorld(true);
    this.mirrorVP.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    // Only donor transforms must be current before the main scene render.
    if (!this.donorSubset) this.cars.updateWorldMatrix(true, true);
    this.mirrorFrustum.setFromProjectionMatrix(this.mirrorVP.value, this.camera.coordinateSystem);
    this.dirtyBundles.clear();
    if (environmentChanged || sizeChanged) {
      for (const bundle of this.bundleOwners.values()) this.dirtyBundles.add(bundle);
    }
    for (const [model, entry] of this.actual) {
      const {shell,parents,bundle} = entry;
      if (bundle && shell.geometry !== model.geometry) this.dirtyBundles.add(bundle);
      shell.geometry=model.geometry;
      shell.visible = !this.donorSubset && model.visible && parents.every((p) => p.visible);
      if (shell.visible) {
        shell.matrix.copy(model.matrixWorld);
        shell.matrixWorldNeedsUpdate = true;
      }
      if (bundle) {
        shell.matrixWorld.copy(model.matrixWorld);
        const submitted = shell.visible && (!shell.frustumCulled || this.mirrorFrustum.intersectsObject(shell));
        if (submitted !== entry.submitted) {
          this.dirtyBundles.add(bundle);
          entry.submitted = submitted;
        }
      }
    }
    for (const bundle of this.dirtyBundles) bundle.needsUpdate = true;
    this.donors.environment = this.scene.environment;
    this.donors.environmentIntensity = this.scene.environmentIntensity;
    this.key.position.copy(this.air.sun.position).sub(this.air.sun.target.position);
    this.key.color.copy(this.air.sun.color);
    this.key.intensity = this.air.sun.intensity;
    if ('colorNode' in this.air.sun) Object.assign(this.key, { colorNode: this.air.sun.colorNode });
    this.hemisphere.color.copy(this.air.hemisphere.color);
    this.hemisphere.groundColor.copy(this.air.hemisphere.groundColor);
    this.hemisphere.intensity = this.air.hemisphere.intensity;
    const previousTarget = r.getRenderTarget(),
      previousFace = r.getActiveCubeFace(),
      previousMip = r.getActiveMipmapLevel(),
      previousMRT = r.getMRT(),
      clear = r.getClearColor(this.clearColor),
      alpha = r.getClearAlpha(),
      autoClear = r.autoClear;
    try {
      r.setRenderTarget(this.target);
      r.setMRT(this.mrt);
      r.setClearColor(0, 0);
      r.autoClear = true;
      r.render(this.donors, this.camera);
    } finally {
      r.setMRT(previousMRT);
      r.setRenderTarget(previousTarget, previousFace, previousMip);
      r.setClearColor(clear, alpha);
      r.autoClear = autoClear;
    }
  }
}
