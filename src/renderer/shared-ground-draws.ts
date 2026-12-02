import { Frustum, Group, InstancedMesh, Matrix4, type Mesh, type Object3D } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

type Range = {start: number; count: number};
type Source = {mesh: InstancedMesh; start: number; limit: number};
type RenderItem = {object: Object3D; context: object};
type Info = {render: {drawCalls: number}};
type Encoder = GPURenderPassEncoder | GPURenderBundleEncoder;
type GroundBackend = {
  draw(item: RenderItem, info: Info): void;
  get(context: object): {currentPass?: Encoder};
};

export function shareGroundDraws(renderer: WebGPURenderer, root: Group, cells: InstancedMesh[]): () => void {
  const batches = new Map<InstancedMesh, Range[]>();
  const groups = new Map<string, InstancedMesh[]>();
  const identity = new Matrix4();
  for (const cell of cells) {
    // These static ground cells share the parent's transform. Preserve individual
    // transforms, ordered/transparent passes, custom colors and all shadow casters elsewhere.
    if (cell.matrixAutoUpdate) cell.updateMatrix();
    if (cell.parent !== root || !cell.matrix.equals(identity) || cell.castShadow ||
        cell.instanceColor || Array.isArray(cell.material) || cell.material.transparent) continue;
    const key = [cell.geometry.uuid, cell.material.uuid, cell.receiveShadow, cell.layers.mask, cell.renderOrder].join('/');
    const bucket = groups.get(key) ?? [];
    bucket.push(cell);
    groups.set(key, bucket);
  }

  const frustum = new Frustum(), clip = new Matrix4();
  const originals: InstancedMesh[] = [];
  for (const cells of groups.values()) {
    if (cells.length < 2) continue;
    const first = cells[0], limit = cells.reduce((n, cell) => n + cell.count, 0);
    const batch = new InstancedMesh(first.geometry, first.material, limit);
    batch.name = first.name + ' and shared ground cells';
    batch.receiveShadow = first.receiveShadow;
    batch.frustumCulled = false;
    batch.layers.mask = first.layers.mask;
    batch.renderOrder = first.renderOrder;
    const sources: Source[] = [];
    let start = 0;
    for (const mesh of cells) {
      sources.push({mesh, start, limit: mesh.count});
      batch.instanceMatrix.array.set(mesh.instanceMatrix.array.subarray(0, mesh.count * 16), start * 16);
      start += mesh.count;
      originals.push(mesh);
      root.remove(mesh);
    }
    batch.userData.groundSourceCells = sources.map(({mesh, start, limit}) => ({name:mesh.name, start, count:limit}));
    root.add(batch);
    const ranges: Range[] = [];
    batches.set(batch, ranges);
    batch.onBeforeRender = (gpu, scene, camera, geometry, material, subGroup) => {
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      ranges.length = 0;
      let drawn = 0;
      for (const entry of sources) {
        const mesh = entry.mesh;
        mesh.matrixWorld.copy(batch.matrixWorld);
        if (!mesh.visible || !mesh.layers.test(camera.layers) || (mesh.frustumCulled && !frustum.intersectsObject(mesh))) continue;
        mesh.onBeforeRender(gpu, scene, camera, geometry, material, subGroup);
        if (mesh.count) {
          ranges.push({start:entry.start, count:mesh.count});
          drawn += mesh.count;
        }
        mesh.count = entry.limit;
      }
      batch.count = drawn;
    };
    // After a view-dependent draw, exports and scene inspection need the entire
    // authored buffer. Every subsequent camera computes its own visible ranges.
    batch.onAfterRender = () => {batch.count = limit;};
  }
  if (!batches.size) return () => {};
  const driver = renderer.backend as unknown as GroundBackend, draw = driver.draw;
  driver.draw = function (item, info) {
    const ranges = batches.get(item.object as InstancedMesh);
    if (!ranges) return draw.call(this, item, info);
    if (!ranges.length) return;
    const encoder = this.get(item.context).currentPass;
    if (!encoder) throw Error('Missing ground render pass');
    // Keep Three's ordinary pipeline, bindings, index/vertex ranges and MRTs.
    // Each physical cell uses its immutable transform range and exact camera LOD.
    const indexed = (item.object as Mesh).geometry.index !== null;
    const kind = indexed ? 'drawIndexed' : 'draw';
    const original = Object.getOwnPropertyDescriptor(encoder, kind);
    const submit = encoder[kind] as (...values: number[]) => void;
    const emit = (vertices: number, ignored: number, base: number, baseVertex = 0) => {
      for (const range of ranges) {
        if (indexed) submit.call(encoder, vertices, range.count, base, baseVertex, range.start);
        else submit.call(encoder, vertices, range.count, base, range.start);
      }
      info.render.drawCalls += ranges.length - 1;
    };
    Object.defineProperty(encoder, kind, {value: emit, writable: true, configurable: true});
    try { draw.call(this, item, info); }
    finally {
      if (original) Object.defineProperty(encoder, kind, original);
      else Reflect.deleteProperty(encoder, kind);
    }
  };
  let released = false;
  return () => {
    if (released) return;
    released = true;
    driver.draw = draw;
    for (const mesh of batches.keys()) {root.remove(mesh);mesh.dispose();}
    for (const mesh of originals) root.add(mesh);
  };
}
