import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, SkinnedMesh, Vector3 } from 'three';
import { CENTER, MeshBVH } from 'three-mesh-bvh';

/** The optical mesh follows the same current vertices and weighted bones as the driver's visible mesh. */
export class PosedWindshieldMesh {
  readonly geometry = new BufferGeometry();
  readonly original: BufferGeometry;
  needsPacking = true;
  readonly tree: MeshBVH;
  readonly auxiliaryBytes: number;
  private readonly matrices: Matrix4[];
  private readonly check = new Matrix4();
  private readonly point = new Vector3();
  private readonly normal = new Vector3();
  private lastVersion = -1;
  private morphs: number[] = [];

  constructor(
    readonly source: SkinnedMesh,
    private readonly useNormals: boolean,
  ) {
    this.original = source.geometry;
    const g = source.geometry,
      count = g.getAttribute('position').count;
    this.geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    if (g.attributes.uv) this.geometry.setAttribute('uv', g.attributes.uv);
    if (useNormals && g.attributes.normal)
      this.geometry.setAttribute('normal', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    this.geometry.setIndex(g.index);
    this.geometry.drawRange = { ...g.drawRange };
    this.geometry.boundingBox = new Box3();
    this.matrices = source.skeleton.bones.map(() => new Matrix4());
    this.update();
    this.tree = new MeshBVH(this.geometry, {
      strategy: CENTER,
      maxLeafTris: 8,
      indirect: true,
      setBoundingBox: false,
      verbose: false,
    });
    const packed = MeshBVH.serialize(this.tree, { cloneBuffers: false }) as ReturnType<
      typeof MeshBVH.serialize
    > & { indirectBuffer: Uint32Array };
    this.auxiliaryBytes =
      packed.roots.reduce((sum, row) => sum + row.byteLength, 0) +
      packed.indirectBuffer.byteLength +
      this.geometry.attributes.position.array.byteLength +
      (this.geometry.attributes.normal?.array.byteLength ?? 0);
  }

  update() {
    const source = this.source,
      g = source.geometry,
      positions = g.getAttribute('position'),
      out = this.geometry.getAttribute('position'),
      normals = this.geometry.getAttribute('normal');
    const morph = source.morphTargetInfluences ?? [];
    const version = 'version' in positions ? positions.version : positions.data.version;
    let changed = this.lastVersion !== version || morph.some((x, i) => x !== this.morphs[i]);
    for (let i = 0; i < this.matrices.length; i++) {
      this.check
        .copy(source.bindMatrixInverse)
        .multiply(source.skeleton.bones[i].matrixWorld)
        .multiply(source.skeleton.boneInverses[i])
        .multiply(source.bindMatrix);
      if (!this.check.equals(this.matrices[i])) {
        this.matrices[i].copy(this.check);
        changed = true;
      }
    }
    if (!changed) return false;
    this.morphs = [...morph];
    this.lastVersion = version;
    const box = this.geometry.boundingBox!;
    box.makeEmpty();
    for (let i = 0; i < positions.count; i++) {
      source.getVertexPosition(i, this.point);
      out.setXYZ(i, this.point.x, this.point.y, this.point.z);
      box.expandByPoint(this.point);
      if (normals) {
        Mesh.prototype.getVertexPosition
          .call(source, i, this.normal)
          .add(this.checkNormal.fromBufferAttribute(g.attributes.normal, i));
        source.applyBoneTransform(i, this.normal).sub(this.point).normalize();
        normals.setXYZ(i, this.normal.x, this.normal.y, this.normal.z);
      }
    }
    this.tree?.refit();
    this.needsPacking = true;
    return true;
  }
  private readonly checkNormal = new Vector3();
}
