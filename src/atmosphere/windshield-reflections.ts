import {
  BufferGeometry, DirectionalLight, Frustum, Group, HalfFloatType, HemisphereLight,
  InstancedMesh, Material, Matrix3, Matrix4, Mesh, MeshBasicMaterial, Object3D,
  PerspectiveCamera, RenderTarget, Scene, Sphere, Texture, Vector3, Vector4, Plane, WebGPUCoordinateSystem,
} from 'three';
import Color4 from 'three/src/renderers/common/Color4.js';
import { MeshPhysicalNodeMaterial, type Node, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { Fn, If, Loop, float, ivec2, mrt, output, positionView, positionWorld, smoothstep, texture, textureLoad, uniform, vec2, vec4 } from 'three/tsl';
import type { Atmosphere } from './environment';

// One capture shared by all rays leaving the hero pane. Camera distance and donor
// depth are world metres. Keep the ordinary filtered scenery outside this volume.
const RANGE = 14, VIEW_RANGE = 18;

export function windshieldFrame(geometry: BufferGeometry) {
  const positions = geometry.getAttribute('position'), indices = geometry.index;
  const center = new Vector3(), normal = new Vector3();
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), centroid = new Vector3(), cross = new Vector3();
  let area = 0;
  for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
    const at = (n: number) => indices ? indices.getX(i + n) : i + n;
    a.fromBufferAttribute(positions, at(0)); b.fromBufferAttribute(positions, at(1)); c.fromBufferAttribute(positions, at(2));
    centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    cross.crossVectors(b.sub(a), c.sub(a));
    const weight = cross.length();
    center.addScaledVector(centroid, weight); normal.add(cross); area += weight;
  }
  if (!area || normal.lengthSq() === 0) throw Error('Degenerate windshield');
  center.divideScalar(area); normal.normalize();
  if (normal.y < 0) normal.negate();
  return {center, normal};
}

type Surface = Material & { map?: Texture | null; alphaMap?: Texture | null };
type Shell = {source: Mesh; proxy: Mesh; ancestors: Object3D[]};

export class WindshieldReflections {
  enabled = true;
  readonly capture = new Scene();
  readonly view = new PerspectiveCamera(85, 1, .04, RANGE);
  readonly target = new RenderTarget(256, 256, {type: HalfFloatType, count: 2});
  private readonly active = uniform(0);
  private readonly origin = uniform(new Vector3());
  private readonly forward = uniform(new Vector3());
  private readonly vp = uniform(new Matrix4());
  private readonly frame: ReturnType<typeof windshieldFrame>;
  private readonly center = new Vector3();
  private readonly plane = new Plane();
  private readonly clip = new Vector4();
  private readonly corner = new Vector4();
  private readonly normal = new Vector3();
  private readonly eye = new Vector3();
  private readonly world = new Matrix4();
  private readonly normals = new Matrix3();
  private readonly frustum = new Frustum();
  private readonly bound = new Sphere();
  private readonly key = new DirectionalLight();
  private readonly fill = new HemisphereLight();
  private readonly clear = new Color4();
  private readonly blockers = new Map<Material, MeshBasicMaterial>();
  private readonly fleets: {root: Object3D; localBound: Sphere; parts: Shell[]; donor: boolean}[] = [];
  private readonly original: Node;
  private readonly surface: MeshPhysicalNodeMaterial;
  private readonly attachment;

  constructor(private renderer: WebGPURenderer, private scene: Scene, private pane: Mesh, cars: Group,
              surroundings: Object3D[], private air: Atmosphere) {
    this.surface = pane.material as MeshPhysicalNodeMaterial;
    if (!this.surface.envNode) throw Error('Hero windshield requires the street reflection environment');
    this.original = this.surface.envNode;
    this.frame = windshieldFrame(pane.geometry);
    this.view.coordinateSystem = WebGPUCoordinateSystem;
    this.view.updateProjectionMatrix();
    this.target.texture.name = 'output';
    const depth = this.target.textures[1];
    depth.name = 'windshieldHit';
    // The depth test needs the nearest surface; coverage is bilinearly filtered
    // at the final color lookup so the returning radiance stays premultiplied.
    const hitAt = (uv: Node) => textureLoad(depth, ivec2(uv.mul(this.target.width).floor().clamp(0, this.target.width - 1)));
    // A static occluder writes depth and a zero donor tag. Its existing
    // environment stays intact wherever it blocks the new traffic radiance.
    const donor = uniform(0).onObjectUpdate(({object}) => object?.userData.windshieldDonor === true ? 1 : 0);
    this.attachment = mrt({output, windshieldHit: vec4(positionView.z.negate(), donor, 0, 1)});
    this.attachment.name = 'Hero windshield nearby traffic';
    const project = (point: Node) => {
      const clip = this.vp.mul(vec4(point, 1));
      return vec2(clip.x.div(clip.w).mul(.5).add(.5), clip.y.div(clip.w).mul(-.5).add(.5));
    };
    const environment = this.original;
    this.surface.envNode = Fn((builder: NodeBuilder) => {
      const context = (builder as NodeBuilder & {context:{getUV?:()=>Node;getTextureLevel?:()=>Node}}).context;
      if (!context.getUV || !context.getTextureLevel || context.getTextureLevel() === float(1)) return environment;
      const ray = context.getUV(), result = environment.toVar();
      If(this.active.greaterThan(0), () => {
        const slope = this.forward.dot(ray), offset = this.forward.dot(positionWorld.sub(this.origin));
        If(slope.greaterThan(.25), () => {
          // March the actual curved-pane ray through the capture's nearest
          // opaque depths. Its origin shifts across the width of the pane.
          const low = float(.05).toVar(), high = float(0).toVar();
          Loop(12, () => {
            const t = low.mul(1.50).add(.07);
            const point = positionWorld.add(ray.mul(t)), uv = project(point);
            const hit = hitAt(uv);
            const inside = uv.x.greaterThan(0).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
            If(high.equal(0), () => {
              If(inside.and(hit.a.greaterThan(.5)).and(hit.x.lessThanEqual(offset.add(slope.mul(t)))),
                () => { high.assign(t); }).Else(() => { low.assign(t); });
            });
          });
          If(high.greaterThan(0), () => {
            Loop(5, () => {
              const t = low.add(high).mul(.5);
              const h = hitAt(project(positionWorld.add(ray.mul(t))));
              If(h.a.greaterThan(.5).and(h.x.lessThanEqual(offset.add(slope.mul(t)))),
                () => { high.assign(t); }).Else(() => { low.assign(t); });
            });
            const uv = project(positionWorld.add(ray.mul(high))), h = hitAt(uv);
            // Reject a silhouette crossing in front of the ray and taper at the
            // capture boundary. Never stretch a last-hit texel across the sky.
            const residual = offset.add(slope.mul(high)).sub(h.x).abs();
            const border = uv.min(uv.oneMinus());
            const strength = smoothstep(0, .025, border.x.min(border.y))
              .mul(smoothstep(.07, .20, residual).oneMinus()).mul(smoothstep(RANGE-2, RANGE, high).oneMinus()).mul(this.active);
            const mask = texture(depth, uv).level(float(0)).y.mul(strength);
            result.assign(result.mul(mask.oneMinus()).add(texture(this.target.texture, uv).level(float(0)).rgb.mul(strength)));
          });
        });
      });
      return result;
    })();
    this.surface.needsUpdate = true;
    this.capture.add(this.key, this.key.target, this.fill);
    for (const root of cars.children) {
      if (!(root instanceof Group)) continue;
      this.addVehicle(root, root.getObjectById(pane.id) === undefined);
    }
    for (const root of surroundings) this.trackBlockers(root);
  }

  private makeParts(root: Object3D, donor: boolean) {
    const parts: Shell[] = [];
    root.updateWorldMatrix(true, true);
    root.traverse(source => {
      if (!(source instanceof Mesh) || source === this.pane || Array.isArray(source.material) ||
          source.material.transparent || !source.material.colorWrite || !source.layers.isEnabled(0)) return;
      let material: Material = source.material;
      if (!donor) {
        let mask = this.blockers.get(material);
        if (!mask) {
          const surface = material as Surface;
          mask = new MeshBasicMaterial({color: 0, side: material.side, alphaTest: material.alphaTest,
            map: material.alphaTest ? surface.map ?? null : null, alphaMap: material.alphaTest ? surface.alphaMap ?? null : null});
          this.blockers.set(material, mask);
        }
        material = mask;
      }
      const proxy = source instanceof InstancedMesh ? new InstancedMesh(source.geometry, material, 0) : new Mesh(source.geometry, material);
      if (proxy instanceof InstancedMesh && source instanceof InstancedMesh) {
        proxy.instanceMatrix = source.instanceMatrix; proxy.count = source.count;
        if (!source.boundingSphere) source.computeBoundingSphere();
        proxy.boundingSphere = source.boundingSphere;
      }
      const ancestors: Object3D[] = [];
      for (let p = source.parent; p; p = p.parent) ancestors.push(p);
      proxy.name = source.name; proxy.userData.windshieldDonor = donor; proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(source.matrixWorld); proxy.visible = source.visible && ancestors.every(p => p.visible);
      parts.push({source, proxy, ancestors}); this.capture.add(proxy);
    });
    return parts;
  }

  private addVehicle(root: Object3D, donor: boolean) {
    const parts = this.makeParts(root, donor), bound = new Sphere(), inverse = root.matrixWorld.clone().invert();
    for (const {source} of parts) {
      if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
      bound.union(this.bound.copy(source.geometry.boundingSphere!).applyMatrix4(source.matrixWorld).applyMatrix4(inverse));
    }
    this.fleets.push({root, localBound: bound, parts, donor});
  }

  trackBlockers(root: Object3D) {
    const parts = this.makeParts(root, false);
    return () => {
      for (const part of parts) {
        this.capture.remove(part.proxy);
      }
    };
  }

  prepare(camera: PerspectiveCamera) {
    this.active.value = 0;
    if (!this.enabled) return;
    let ancestor: Object3D | null = this.pane;
    while (ancestor && ancestor !== this.scene) {
      if (!ancestor.visible) return;
      ancestor = ancestor.parent;
    }
    if (!ancestor) return;
    camera.updateWorldMatrix(true, false); this.pane.updateWorldMatrix(true, false);
    this.center.copy(this.frame.center).applyMatrix4(this.pane.matrixWorld);
    this.eye.setFromMatrixPosition(camera.matrixWorld).sub(this.center);
    const distance = this.eye.length();
    if (distance >= VIEW_RANGE || distance < .05) return;
    this.frustum.setFromProjectionMatrix(this.world.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    if (!this.frustum.intersectsObject(this.pane)) return;
    this.normal.copy(this.frame.normal).applyNormalMatrix(this.normals.getNormalMatrix(this.pane.matrixWorld));
    this.eye.divideScalar(distance);
    if (this.eye.dot(this.normal) < .035) return;
    this.forward.value.copy(this.eye).negate().reflect(this.normal);
    // A reflected eye puts the projected rays for planar portions of the glass
    // on exactly the same texels as their ray origin. The depth march handles
    // the separate, interpolated normal at each point of the curved pane.
    this.origin.value.copy(this.center).addScaledVector(this.forward.value, -distance);
    this.view.position.copy(this.origin.value);
    this.view.far = distance + RANGE;
    this.view.updateProjectionMatrix();
    this.view.up.set(0, Math.abs(this.forward.value.y) > .99 ? 0 : 1, Math.abs(this.forward.value.y) > .99 ? 1 : 0);
    this.view.lookAt(this.eye.copy(this.origin.value).add(this.forward.value)); this.view.updateMatrixWorld(true);
    // Clip the volume on the glass side of the reflected eye. The ordinary
    // depth buffer would otherwise start inside the hero cabin and see its roof.
    this.plane.setFromNormalAndCoplanarPoint(this.normal, this.center);
    this.plane.constant += .035;
    this.plane.applyMatrix4(this.view.matrixWorldInverse);
    this.clip.set(this.plane.normal.x,this.plane.normal.y,this.plane.normal.z,this.plane.constant);
    const projection = this.view.projectionMatrix, e = projection.elements;
    this.corner.set(Math.sign(this.clip.x),Math.sign(this.clip.y),1,1).applyMatrix4(this.view.projectionMatrixInverse);
    this.clip.multiplyScalar(1 / this.clip.dot(this.corner));
    e[2] = this.clip.x; e[6] = this.clip.y; e[10] = this.clip.z; e[14] = this.clip.w;
    this.view.projectionMatrixInverse.copy(projection).invert();
    this.vp.value.multiplyMatrices(projection, this.view.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.vp.value, this.view.coordinateSystem);
    let hasDonor = false;
    for (const fleet of this.fleets) {
      fleet.root.updateWorldMatrix(true, false);
      this.bound.copy(fleet.localBound).applyMatrix4(fleet.root.matrixWorld);
      const nearby = fleet.root.visible && this.bound.distanceToPoint(this.center) < RANGE && this.frustum.intersectsSphere(this.bound);
      if (nearby) fleet.root.updateWorldMatrix(false, true);
      hasDonor ||= nearby && fleet.donor;
      for (const {source, proxy, ancestors} of fleet.parts) {
        proxy.visible = nearby && source.visible && ancestors.every(p => p.visible);
        if (proxy.visible) {
          proxy.geometry = source.geometry; proxy.matrix.copy(source.matrixWorld); proxy.matrixWorldNeedsUpdate = true;
        }
      }
    }
    if (!hasDonor) return;
    this.active.value = Math.min(1, (VIEW_RANGE-distance)/2);
    const r = this.renderer, oldTarget = r.getRenderTarget(), oldFace = r.getActiveCubeFace(), oldMip = r.getActiveMipmapLevel();
    const oldMrt = r.getMRT(), clear = r.getClearColor(this.clear), alpha = r.getClearAlpha(), auto = r.autoClear;
    this.capture.environment = this.scene.environment; this.capture.environmentIntensity = this.scene.environmentIntensity;
    this.key.position.copy(this.air.sun.position).sub(this.air.sun.target.position);
    this.key.color.copy(this.air.sun.color); this.key.intensity = this.air.sun.intensity;
    if ('colorNode' in this.air.sun) Object.assign(this.key, {colorNode: this.air.sun.colorNode});
    this.fill.color.copy(this.air.hemisphere.color); this.fill.groundColor.copy(this.air.hemisphere.groundColor);
    this.fill.intensity = this.air.hemisphere.intensity;
    try {
      r.setRenderTarget(this.target); r.setMRT(this.attachment); r.setClearColor(0, 0); r.autoClear = true;
      r.render(this.capture, this.view);
    } finally {
      r.setMRT(oldMrt); r.setRenderTarget(oldTarget, oldFace, oldMip); r.setClearColor(clear, alpha); r.autoClear = auto;
    }
  }

  dispose() {
    this.surface.envNode = this.original; this.surface.needsUpdate = true;
    this.target.dispose(); this.capture.clear();
    for (const material of this.blockers.values()) material.dispose();
  }
}
