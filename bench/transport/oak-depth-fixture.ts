import {
  AmbientLight, Box3, BoxGeometry, Color, DirectionalLight, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicNodeMaterial, PerspectiveCamera, RenderTarget, Scene, Vector3, WebGPURenderer,
} from 'three/webgpu';
import Color4 from 'three/src/renderers/common/Color4.js';
import { vec4 } from 'three/tsl';
import { ThinLeafMaterial } from '../../src/vegetation/material';
import { loadOakAtlas, makeOakDepthProxy, sha256 } from './oak-depth-atlas';

type Mode = 'mesh' | 'flat' | 'depth';
const renderWidth = 1920, renderHeight = 1080;
const padding = 8, supersample = 2;

export async function openOakDepthFixture(
  base: string, renderer: WebGPURenderer, sourceScene: Scene, registeredCamera: PerspectiveCamera,
) {
  const atlas = await loadOakAtlas(base);
  const specimenScene = new Scene();
  specimenScene.background = new Color(0);
  specimenScene.environment = sourceScene.environment;
  specimenScene.environmentIntensity = sourceScene.environmentIntensity;
  const ambient = new AmbientLight(0xd4dded, 0.2);
  const sun = new DirectionalLight(0xfff1d8, 2);
  sun.position.set(-4, 7, -3);
  specimenScene.add(ambient, sun);
  const roots = new Group();
  specimenScene.add(roots);

  const stands: InstancedMesh[] = [];
  sourceScene.traverse(object => {
    if (object instanceof InstancedMesh && object.name === 'Coastal live oak: leaves') stands.push(object);
  });
  const placement = new Matrix4();
  const controls = new Map(await Promise.all(atlas.manifest.specimens.map(async specimen => {
    const expected = new Matrix4().fromArray(specimen.instanceMatrix);
    const found: InstancedMesh[] = [];
    for (const stand of stands) {
      stand.updateWorldMatrix(true, false);
      for (let i = 0; i < stand.count; i++) {
        stand.getMatrixAt(i, placement);
        placement.premultiply(stand.matrixWorld);
        if (placement.elements.every((v, j) => Math.abs(v - expected.elements[j]) < 1e-6)) found.push(stand);
      }
    }
    if (found.length !== 1) throw Error('Expected one exact runtime match for ' + specimen.id + ', got ' + found.length);
    const stand = found[0];
    const form = atlas.manifest.forms[specimen.form];
    async function geometryHash(array: ArrayBufferView) {
      return sha256(Uint8Array.from(new Uint8Array(array.buffer, array.byteOffset, array.byteLength)));
    }
    if (!stand.geometry.index || await geometryHash(stand.geometry.attributes.position.array) !== form.positionSha256 ||
        await geometryHash(Uint32Array.from(stand.geometry.index.array)) !== form.indicesSha256) {
      throw Error('Source geometry differs for ' + specimen.id);
    }
    const sourceMaterial = stand.material;
    if (!(sourceMaterial instanceof ThinLeafMaterial)) throw Error('Expected original oak shader');
    const restMaterial = sourceMaterial.clone();
    restMaterial.diffuseSheet = sourceMaterial.diffuseSheet;
    // The baked geometry is at rest. Camera motion is the variable in this fixture.
    restMaterial.positionNode = null;
    const original = new Mesh(stand.geometry, restMaterial);
    original.matrix.copy(expected);
    original.matrixAutoUpdate = false;
    original.updateMatrixWorld(true);
    stand.geometry.computeBoundingBox();
    const bounds = stand.geometry.boundingBox!.clone();
    const proxy = makeOakDepthProxy(atlas, specimen, bounds);
    const center = new Vector3().fromArray(atlas.manifest.forms[specimen.form].center).applyMatrix4(expected);
    roots.add(original, proxy.mesh);
    return [specimen.id, { original, proxy, center, bounds, expected }] as const;
  })));

  const blockerGeometry = new BoxGeometry(.55, .55, .12);
  const blocker = new Mesh(blockerGeometry, new MeshBasicNodeMaterial({ color: 0xff0000, toneMapped: false }));
  specimenScene.add(blocker);
  const target = new RenderTarget(1, 1);
  const previousClear = new Color4();
  const white = vec4(1);
  const axis = new Vector3(0, 1, 0);
  const v = new Vector3();

  async function render(id: string, mode: Mode, angle: number, radiusMultiplier: number,
    diagnostic: 'coverage' | 'beauty' | 'blocker', blockerDistance = 0, registered = false) {
    const item = controls.get(id);
    if (!item) throw Error('Unknown specimen ' + id);
    const camera = registeredCamera.clone();
    camera.clearViewOffset();
    if (!registered) {
      const arm = camera.position.sub(item.center).applyAxisAngle(axis, angle * Math.PI / 180);
      camera.position.copy(arm.multiplyScalar(radiusMultiplier).add(item.center));
      camera.lookAt(item.center);
    }
    camera.updateMatrixWorld(true);

    const pixels = [];
    for (const x of [item.bounds.min.x, item.bounds.max.x]) {
      for (const y of [item.bounds.min.y, item.bounds.max.y]) {
        for (const z of [item.bounds.min.z, item.bounds.max.z]) {
          v.set(x, y, z).applyMatrix4(item.expected).project(camera);
          pixels.push([(v.x * .5 + .5) * renderWidth, (.5 - v.y * .5) * renderHeight]);
        }
      }
    }
    const x = Math.floor(Math.min(...pixels.map(pt => pt[0]))) - padding;
    const y = Math.floor(Math.min(...pixels.map(pt => pt[1]))) - padding;
    const width = Math.ceil(Math.max(...pixels.map(pt => pt[0]))) - x + padding;
    const height = Math.ceil(Math.max(...pixels.map(pt => pt[1]))) - y + padding;
    if (width < 1 || height < 1 || width > 512 || height > 512) throw Error('Invalid oak crop');
    camera.setViewOffset(renderWidth * supersample, renderHeight * supersample, x * supersample,
      y * supersample, width * supersample, height * supersample);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const frame = item.proxy.update(camera, mode === 'flat' ? 'flat' : 'depth');
    for (const value of controls.values()) {
      value.original.visible = value === item && mode === 'mesh';
      value.proxy.mesh.visible = value === item && mode !== 'mesh';
    }
    const active = mode === 'mesh' ? item.original.material : item.proxy.mesh.material;
    active.outputNode = diagnostic !== 'beauty' ? vec4(1) : null;
    active.needsUpdate = true;
    blocker.visible = diagnostic === 'blocker';
    if (blocker.visible) {
      const intoScene = v.subVectors(item.center, camera.position).normalize();
      blocker.position.copy(item.center).addScaledVector(intoScene, blockerDistance);
      blocker.quaternion.copy(camera.quaternion);
    }
    target.setSize(width * supersample, height * supersample);
    const previousTarget = renderer.getRenderTarget();
    const previousMRT = renderer.getMRT();
    const previousAlpha = renderer.getClearAlpha();
    renderer.getClearColor(previousClear);
    try {
      renderer.setClearColor(0, 0);
      renderer.setRenderTarget(target);
      renderer.setMRT(null);
      // Use the same shader and same pose for the first render and the readback.
      renderer.render(specimenScene, camera);
      const gpuBytes = await renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height);
      const rowBytes = target.width * 4;
      const stride = Math.ceil(rowBytes / 256) * 256;
      if (!(gpuBytes instanceof Uint8Array) || gpuBytes.length !== (target.height - 1) * stride + rowBytes) {
        throw Error('Unexpected RGBA8 readback stride');
      }
      const rgba = new Uint8Array(rowBytes * target.height);
      for (let row = 0; row < target.height; row++) {
        rgba.set(gpuBytes.subarray(row * stride, row * stride + rowBytes), row * rowBytes);
      }
      return { bytes: Array.from(rgba), x, y, width, height, supersample, frame };
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.setMRT(previousMRT);
      renderer.setClearColor(previousClear, previousAlpha);
    }
  }
  return { render, source: atlas.manifest.source, specimens: [...controls.keys()] };
}
