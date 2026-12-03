import {
  Box3,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  NearestFilter,
  RGBAFormat,
  SkinnedMesh,
  Texture,
  UnsignedByteType,
  Vector2,
  Vector3,
} from 'three';
import { CENTER, MeshBVH } from 'three-mesh-bvh';
import { PosedWindshieldMesh } from './windshield-posed';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { texture, uniform, wgsl, wgslFn } from 'three/tsl';

const WIDTH = 2048,
  TILE = 256,
  TILE_COLUMNS = 8;
const box = new Box3(),
  temp = new Matrix4(),
  inverse = new Matrix4();
type RayPart = { source: Mesh; proxy: Mesh; ancestors?: { visible: boolean }[] };
type Placement = { part: RayPart; matrix: Matrix4; bounds: Box3; geometry?: BufferGeometry };
type Range = { start: number; end: number };
type Paint = Material & {
  color?: Color;
  map?: Texture | null;
  alphaMap?: Texture | null;
  metalness?: number;
  metalnessMap?: Texture | null;
  isMeshBasicMaterial?: boolean;
};
const white = new Color(1, 1, 1);

function floatImage(array: Float32Array<ArrayBuffer>, width: number, height: number) {
  const t = new DataTexture(array, width, height, RGBAFormat, FloatType);
  t.magFilter = t.minFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Stable texel addresses. Reallocation changes the texture, never an existing address. */
class FloatTable {
  data = new Float32Array(WIDTH * 4);
  length = 0;
  readonly node = texture(floatImage(this.data, WIDTH, 1));
  protected uploaded = -1;
  dispose() {
    this.node.value.dispose();
    const empty = new Float32Array(0);
    (this.node.value as DataTexture).image.data = empty;
    this.data = empty;
    this.length = 0;
  }
  reserve(texels: number) {
    if (texels * 4 <= this.data.length) return;
    let size = this.data.length;
    const elementsPerRow = WIDTH * 4;
    while (size < texels * 4) {
      size = size < 4 * 1024 * 1024 ? size * 2 : Math.ceil((size * 1.25) / elementsPerRow) * elementsPerRow;
    }
    const fresh = new Float32Array(size);
    fresh.set(this.data);
    this.data = fresh;
  }
  resetRows(rows: number) {
    // The all-donors preparation draw has a much larger instance table than a driving frame.
    this.length = 0;
    this.data = new Float32Array(rows * WIDTH * 4);
    this.uploaded = -1;
    this.upload(true);
  }
  put(a: number, b: number, c: number, d: number) {
    const at = this.length++;
    this.reserve(this.length);
    const i = at * 4;
    this.data[i] = a;
    this.data[i + 1] = b;
    this.data[i + 2] = c;
    this.data[i + 3] = d;
    return at;
  }
  upload(dynamic = false, renderer?: WebGPURenderer) {
    if (!dynamic && this.uploaded === this.length) return;
    const previous = this.node.value;
    if ((previous as DataTexture).image.data !== this.data) {
      this.node.value = floatImage(this.data, WIDTH, this.data.length / (WIDTH * 4));
      previous.dispose();
    } else if (renderer && this.uploaded > 0 && !dynamic) {
      // Appending one new mesh must not retransmit every resident vehicle.
      const firstRow = Math.floor(this.uploaded / WIDTH),
        lastRow = Math.ceil(this.length / WIDTH);
      const rows = floatImage(
        this.data.subarray(firstRow * WIDTH * 4, lastRow * WIDTH * 4),
        WIDTH,
        lastRow - firstRow,
      );
      renderer.initTexture(rows);
      renderer.copyTextureToTexture(rows, this.node.value, null, new Vector2(0, firstRow));
      rows.dispose();
    } else this.node.value.needsUpdate = true;
    this.uploaded = this.length;
  }
}

function octahedral(x: number, y: number, z: number) {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  x /= sum;
  y /= sum;
  if (z < 0) {
    const a = x;
    x = (1 - Math.abs(y)) * Math.sign(x || 1);
    y = (1 - Math.abs(a)) * Math.sign(y || 1);
  }
  return Math.round((x * 0.5 + 0.5) * 4095) + 4096 * Math.round((y * 0.5 + 0.5) * 4095);
}

class GeometryTable extends FloatTable {
  private ranges = new Map<BufferGeometry, Range>();
  private mutableStarts = new Map<BufferGeometry, number>();
  has(g: BufferGeometry) {
    return this.ranges.has(g);
  }
  private dirtyRows = new Map<BufferGeometry, [number, number]>();
  private staging = new Map<BufferGeometry, DataTexture>();

  posedUploadBytes = 0;
  get stagedPoseBytes() {
    let bytes = 0;
    for (const rows of this.staging.values()) bytes += rows.image.data?.byteLength ?? 0;
    return bytes;
  }
  override upload(dynamic = false, renderer?: WebGPURenderer) {
    this.posedUploadBytes = 0;
    const full = this.uploaded < 0 || (this.node.value as DataTexture).image.data !== this.data;
    super.upload(dynamic, renderer);
    if (!full && this.dirtyRows.size) {
      if (!renderer) this.node.value.needsUpdate = true;
      else
        for (const [key, [begin, end]] of this.dirtyRows) {
          const slice = this.data.subarray(begin * WIDTH * 4, end * WIDTH * 4);
          this.posedUploadBytes += slice.byteLength;
          let rows = this.staging.get(key);
          if (!rows) {
            rows = floatImage(slice, WIDTH, end - begin);
            this.staging.set(key, rows);
          } else {
            rows.image.data = slice;
            rows.needsUpdate = true;
          }
          renderer.initTexture(rows);
          renderer.copyTextureToTexture(rows, this.node.value, null, new Vector2(0, begin));
        }
    }
    this.dirtyRows.clear();
  }
  private pinned = new Map<BufferGeometry, Range>();
  pinnedLength = 0;
  pin() {
    this.pinned = new Map(this.ranges);
    this.pinnedLength = this.length;
  }
  retain(active: Placement[]) {
    // Leave fleet LODs resident; recycle scenery between distant stretches of road.
    if (
      this.length < 8 * 1024 * 1024 ||
      !active.some((p) => !this.ranges.has(p.geometry ?? p.part.source.geometry))
    )
      return;
    this.ranges = new Map(this.pinned);
    this.length = this.pinnedLength;
    this.uploaded = Math.min(this.uploaded, this.length);
  }
  override dispose() {
    for (const t of this.staging.values()) t.dispose();
    this.staging.clear();
    this.dirtyRows.clear();
    this.mutableStarts.clear();
    this.ranges.clear();
    this.pinned.clear();
    super.dispose();
  }
  get(g: BufferGeometry, posedTree?: MeshBVH) {
    const cached = this.ranges.get(g);
    if (cached && !posedTree) return cached;
    const used = this.length;
    if (posedTree) {
      if (cached) this.length = this.mutableStarts.get(g)!;
      else this.mutableStarts.set(g, this.length);
    }
    // Build on a descriptor sharing read-only vertex attributes. The production
    // index order, geometry groups and draw ranges stay owned by the renderer.
    const pos = g.getAttribute('position'),
      uv = g.getAttribute('uv'),
      norm = g.getAttribute('normal');
    let bvh = posedTree;
    if (!bvh) {
      const input = new BufferGeometry();
      input.setAttribute('position', pos);
      input.setIndex(g.index);
      input.drawRange = { ...g.drawRange };
      bvh = new MeshBVH(input, {
        strategy: CENTER,
        maxLeafTris: 8,
        indirect: true,
        setBoundingBox: false,
        verbose: false,
      });
    }
    const serialized = MeshBVH.serialize(bvh, { cloneBuffers: false }) as ReturnType<
      typeof MeshBVH.serialize
    > & { indirectBuffer: Uint32Array };
    const ids = serialized.indirectBuffer;
    const triangles = this.length;
    this.reserve(this.length + ids.length * 6);
    for (let i = 0; i < ids.length; i++) {
      const j = ids[i] * 3,
        a = g.index ? g.index.getX(j) : j,
        b = g.index ? g.index.getX(j + 1) : j + 1,
        c = g.index ? g.index.getX(j + 2) : j + 2;
      const x = pos.getX(a),
        y = pos.getY(a),
        z = pos.getZ(a);
      this.put(x, y, z, uv?.getX(a) ?? 0);
      this.put(pos.getX(b) - x, pos.getY(b) - y, pos.getZ(b) - z, uv?.getX(b) ?? 0);
      this.put(pos.getX(c) - x, pos.getY(c) - y, pos.getZ(c) - z, uv?.getX(c) ?? 0);
      this.put(uv?.getY(a) ?? 0, uv?.getY(b) ?? 0, uv?.getY(c) ?? 0, 0);
      this.put(
        norm ? octahedral(norm.getX(a), norm.getY(a), norm.getZ(a)) : 0,
        norm ? octahedral(norm.getX(b), norm.getY(b), norm.getZ(b)) : 0,
        norm ? octahedral(norm.getX(c), norm.getY(c), norm.getZ(c)) : 0,
        norm ? 1 : 0,
      );
    }
    const start = this.length,
      ancestors: number[] = [];
    // Depth-first layout with escape addresses allows stackless GPU traversal.
    bvh.traverse((depth, leaf, raw, offset, count) => {
      const bounds = raw as unknown as Float32Array;
      while (ancestors.length > depth) {
        const parent = ancestors.pop()!;
        this.data[parent * 4 + 3] = this.length;
      }
      const at = this.put(bounds[0], bounds[1], bounds[2], leaf ? -count : 0);
      this.put(bounds[3], bounds[4], bounds[5], leaf ? triangles + offset * 5 : 0);
      if (!leaf) ancestors.push(at);
    });
    while (ancestors.length) {
      this.data[ancestors.pop()! * 4 + 3] = this.length;
    }
    const range = { start, end: this.length };
    this.ranges.set(g, range);
    if (cached && posedTree) {
      if (start !== cached.start || this.length !== cached.end)
        throw Error('Refitting changed windshield blocker topology');
      this.dirtyRows.set(g, [Math.floor(triangles / WIDTH), Math.ceil(this.length / WIDTH)]);
      this.length = used;
    }
    return range;
  }
}

class SurfaceTiles {
  private readonly ids = new WeakMap<Texture, number>();
  private bytes = new Uint8Array(TILE_COLUMNS * TILE * TILE * 4);
  private count = 1;
  private dirty = false;
  readonly node = texture(this.image());
  dispose() {
    this.node.value.dispose();
    this.bytes = new Uint8Array(0);
    (this.node.value as DataTexture).image.data = this.bytes;
  }
  private image() {
    const width = TILE_COLUMNS * TILE,
      t = new DataTexture(this.bytes, width, this.bytes.length / (width * 4), RGBAFormat, UnsignedByteType);
    t.needsUpdate = true;
    return t;
  }
  get(t: Texture | null | undefined) {
    if (!t?.image) return 0;
    const found = this.ids.get(t);
    if (found !== undefined) return found;
    const id = this.count++,
      width = TILE * TILE_COLUMNS,
      row = Math.floor(id / TILE_COLUMNS),
      column = id % TILE_COLUMNS;
    const required = (row + 1) * TILE * width * 4;
    if (this.bytes.length < required) {
      let size = this.bytes.length;
      while (size < required) size *= 2;
      const larger = new Uint8Array(size);
      larger.set(this.bytes);
      this.bytes = larger;
    }
    const canvas = new OffscreenCanvas(TILE, TILE),
      ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const src = t.image as { data?: ArrayLike<number>; width: number; height: number };
    if (src.data) {
      const source = new OffscreenCanvas(src.width, src.height),
        cx = source.getContext('2d')!;
      const bytes = new Uint8ClampedArray(src.width * src.height * 4);
      for (let i = 0; i < bytes.length; i++) bytes[i] = src.data[i] ?? 255;
      cx.putImageData(new ImageData(bytes, src.width, src.height), 0, 0);
      ctx.drawImage(source, 0, 0, TILE, TILE);
    } else ctx.drawImage(t.image as CanvasImageSource, 0, 0, TILE, TILE);
    const data = ctx.getImageData(0, 0, TILE, TILE).data;
    for (let y = 0; y < TILE; y++) {
      const sourceRow = t.flipY ? TILE - 1 - y : y;
      this.bytes.set(
        data.subarray(sourceRow * TILE * 4, (sourceRow + 1) * TILE * 4),
        ((row * TILE + y) * width + column * TILE) * 4,
      );
    }
    this.ids.set(t, id);
    this.dirty = true;
    return id;
  }
  upload() {
    if (!this.dirty) return;
    const old = this.node.value;
    if ((old as DataTexture).image.data !== this.bytes) {
      this.node.value = this.image();
      old.dispose();
    } else old.needsUpdate = true;
    this.dirty = false;
  }
}

// Separate textures keep large immutable triangle data off the per-frame upload.
const readTable = wgsl(`fn windshieldTexel(table: texture_2d<f32>, address: i32) -> vec4f {
  return textureLoad(table, vec2i(address % ${WIDTH}, address / ${WIDTH}), 0);
}`);
const trace = wgslFn(
  `fn windshieldTrace(ro: vec3f, rd: vec3f, geometry: texture_2d<f32>, frame: texture_2d<f32>, tiles: texture_2d<f32>, entries: i32, blockerStart: i32) -> mat3x3f {
  // Columns carry linear albedo, world normal, and (distance, unlit flag, diffuse fraction).
  var closest=14.0; var winner=-1i; var triangle=0i; var bary=vec3f(0); var top=0i;
  let worldInv=sign(rd+vec3f(1e-20))/max(abs(rd),vec3f(1e-12));
  loop {
    if(top>=entries){break;}
    // All donor records precede blockers. A ray with no donor can return the
    // existing environment immediately, irrespective of its static occluders.
    if(top>=blockerStart && winner<0){break;}
    let mn=windshieldTexel(frame,top);
    let mx=windshieldTexel(frame,top+1);
    let l=(mn.xyz-ro)*worldInv;let r=(mx.xyz-ro)*worldInv;
    let t0=min(l,r);let t1=max(l,r);
    let near=max(max(t0.x,t0.y),max(t0.z,0.006));let far=min(min(t1.x,t1.y),min(t1.z,closest));
    if(near>far){top=i32(mn.w);continue;}
    if(mx.w<0.0){top+=2;continue;}
    let m=i32(mx.w);top+=2;
    let m0=windshieldTexel(frame,m);
    let m1=windshieldTexel(frame,m+1);
    let m2=windshieldTexel(frame,m+2);
    let geom=windshieldTexel(frame,m+3);
    let surface=windshieldTexel(frame,m+5);
    let o=vec3f(dot(m0,vec4f(ro,1)),dot(m1,vec4f(ro,1)),dot(m2,vec4f(ro,1)));
    let d=vec3f(dot(m0.xyz,rd),dot(m1.xyz,rd),dot(m2.xyz,rd));
    let dinv=sign(d+vec3f(1e-20))/max(abs(d),vec3f(1e-12));
    var n=i32(geom.x);
    loop{
      if(n>=i32(geom.y)){break;}
      let a=windshieldTexel(geometry,n);
      let b=windshieldTexel(geometry,n+1);
      let left=(a.xyz-o)*dinv;let right=(b.xyz-o)*dinv;
      let lo=min(left,right);let hi=max(left,right);
      let tn=max(max(lo.x,lo.y),max(lo.z,0.006));let tf=min(min(hi.x,hi.y),min(hi.z,closest));
      let step=select(n+2,i32(a.w),a.w>=0.0);
      if(tn>tf){n=step;continue;}
      n+=2;if(a.w>=0.0){continue;}
      for(var j=0i;j<i32(-a.w);j++){
        let t=i32(b.w)+j*5;
        let p=windshieldTexel(geometry,t);
        let q=windshieldTexel(geometry,t+1);
        let s=windshieldTexel(geometry,t+2);
        let pv=cross(d,s.xyz);let det=dot(q.xyz,pv);
        if(abs(det)<1e-10 || (geom.z==0.0 && det<=0.0) || (geom.z==1.0 && det>=0.0)){continue;}
        let tv=o-p.xyz;let u=dot(tv,pv)/det;if(u<0.0||u>1.0){continue;}
        let cv=cross(tv,q.xyz);let v=dot(d,cv)/det;if(v<0.0||u+v>1.0){continue;}
        let dist=dot(s.xyz,cv)/det;if(dist<0.006||dist>=closest){continue;}
        let w=vec3f(1.0-u-v,u,v);
        if(surface.z>0.0){
          let uvTransform=windshieldTexel(frame,m+6);
          let uvY=windshieldTexel(geometry,t+3);
          let baseUV=vec2f(dot(vec3f(p.w,q.w,s.w),w),dot(uvY.xyz,w));
          let uv=fract(baseUV*uvTransform.xy+uvTransform.zw);
          let xy=vec2i(clamp(uv*256.0,vec2f(0),vec2f(255)));
          var rgba=vec4f(1);
          if(surface.x>0.0){let tile=i32(surface.x);rgba=textureLoad(tiles,vec2i(tile%8,tile/8)*256+xy,0);}
          var alpha=rgba.a;
          if(surface.y>0.0){let tile=i32(surface.y);alpha*=textureLoad(tiles,vec2i(tile%8,tile/8)*256+xy,0).g;}
          if(alpha<surface.z){continue;}
        }
        // A closer blocker proves this donor is hidden, even if more blockers lie behind it.
        if(geom.w==0.0){return mat3x3f();}
        closest=dist; winner=m; triangle=t; bary=w;
      }
    }
  }
  if(winner<0){return mat3x3f();}
  // Shade only the nearest visible donor. Most traversal candidates need only depth.
  let m=winner; let t=triangle; let w=bary;
  let m0=windshieldTexel(frame,m); let m1=windshieldTexel(frame,m+1); let m2=windshieldTexel(frame,m+2);
  let paint=windshieldTexel(frame,m+4); let surface=windshieldTexel(frame,m+5);
  let uvTransform=windshieldTexel(frame,m+6);
  let p=windshieldTexel(geometry,t); let q=windshieldTexel(geometry,t+1); let s=windshieldTexel(geometry,t+2);
  let uvY=windshieldTexel(geometry,t+3);
  let baseUV=vec2f(dot(vec3f(p.w,q.w,s.w),w),dot(uvY.xyz,w));
  let uv=fract(baseUV*uvTransform.xy+uvTransform.zw);
  let xy=vec2i(clamp(uv*256.0,vec2f(0),vec2f(255)));
  var rgba=vec4f(1);
  if(surface.x>0.0){let tile=i32(surface.x);rgba=textureLoad(tiles,vec2i(tile%8,tile/8)*256+xy,0);}
  let c=paint.rgb*select(pow((rgba.rgb+0.055)/1.055,vec3f(2.4)),rgba.rgb/12.92,rgba.rgb<=vec3f(.04045));
  let packed=windshieldTexel(geometry,t+4);
  var local=cross(q.xyz,s.xyz);
  if(packed.w>0.0){
    local=vec3f(0);
    for(var k=0i;k<3;k++){
      let bits=u32(packed[k]);let oct=vec2f(f32(bits%4096u),f32(bits/4096u))/4095.0*2.0-1.0;
      var vn=vec3f(oct,1.0-abs(oct.x)-abs(oct.y));
      if(vn.z<0.0){vn=vec3f((1.0-abs(vn.yx))*sign(vn.xy+vec2f(1e-8)),vn.z);}
      local+=normalize(vn)*w[k];
    }
  }
  let norm=normalize(m0.xyz*local.x+m1.xyz*local.y+m2.xyz*local.z);
  var metalness=max(0.0,paint.w);
  if(surface.w>0.0){
    let metalUV=windshieldTexel(frame,m+7);
    let coord=vec2i(fract(baseUV*metalUV.xy+metalUV.zw)*256.0);
    let tile=i32(surface.w);
    metalness*=textureLoad(tiles,vec2i(tile%8,tile/8)*256+coord,0).b;
  }
  return mat3x3f(c,norm,vec3f(closest,select(0.0,1.0,paint.w<0.0),1.0-metalness));
}`,
  [readTable],
);

export class WindshieldRayScene {
  constructor(private renderer?: WebGPURenderer) {}
  private geometry = new GeometryTable();
  private frames = new FloatTable();
  private tiles = new SurfaceTiles();
  private readonly count = uniform(0, 'int');
  private readonly blockerStart = uniform(0, 'int');
  readonly sun = uniform(new Vector3(0, 1, 0));
  readonly direct = uniform(new Vector3(1, 1, 1));
  readonly sky = uniform(new Vector3(1, 1, 1));
  private statics = new Map<RayPart, Placement[]>();
  private neighborhood = new Box3();
  private localScenery: Placement[] = [];
  finishPreparation() {
    this.clearNeighborhood();
    this.count.value = 0;
    this.frames.resetRows(2);
    this.renderer?.initTexture(this.frames.node.value);
    this.stats.reservedFrameBytes = this.frames.data.byteLength;
  }
  private clearNeighborhood() {
    this.neighborhood.makeEmpty();
    this.localScenery = [];
  }
  private cells = new WeakMap<InstancedMesh, { bins: Map<string, number[]>; radius: number }>();
  private largeBounds = new WeakMap<Mesh, Box3>();
  readonly stats = {
    placements: 0,
    geometryBytes: 0,
    frameBytes: 0,
    reservedGeometryBytes: 0,
    reservedFrameBytes: 0,
    pinnedGeometryBytes: 0,
    posedUploadBytes: 0,
    posedAuxiliaryBytes: 0,
    posedStagingTextureBytes: 0,
  };
  private poses = new WeakMap<SkinnedMesh, PosedWindshieldMesh>();
  private sourcePoses = new WeakMap<BufferGeometry, PosedWindshieldMesh>();
  private liveGeometry(part: RayPart) {
    const source = part.source;
    if (!(source instanceof SkinnedMesh)) return source.geometry;
    let pose = this.poses.get(source);
    if (!pose || pose.original !== source.geometry) {
      this.stats.posedAuxiliaryBytes -= pose?.auxiliaryBytes ?? 0;
      pose = new PosedWindshieldMesh(source, !!part.proxy.userData.windshieldDonor);
      this.stats.posedAuxiliaryBytes += pose.auxiliaryBytes;
      this.poses.set(source, pose);
      this.sourcePoses.set(pose.geometry, pose);
    } else pose.update();
    return pose.geometry;
  }
  private triangleRange(g: BufferGeometry) {
    const pose = this.sourcePoses.get(g);
    if (pose && (pose.needsPacking || !this.geometry.has(g))) {
      const range = this.geometry.get(g, pose.tree);
      pose.needsPacking = false;
      return range;
    }
    return this.geometry.get(g);
  }
  async prime(parts: RayPart[], alternates: Iterable<BufferGeometry>) {
    const geometries = new Set(alternates);
    for (const part of parts) {
      const { source, proxy } = part;
      geometries.add(this.liveGeometry(part));
      const material = source.material as Paint;
      if (proxy.userData.windshieldDonor || material.alphaTest) this.tiles.get(material.map);
      if (proxy.userData.windshieldDonor && material.metalness) this.tiles.get(material.metalnessMap);
      if (material.alphaTest) this.tiles.get(material.alphaMap);
    }
    let slice = performance.now();
    for (const g of geometries) {
      this.triangleRange(g);
      if (performance.now() - slice > 18) {
        await new Promise<void>((done) => requestAnimationFrame(() => done()));
        slice = performance.now();
      }
    }
    this.geometry.pin();
    this.stats.pinnedGeometryBytes = this.geometry.pinnedLength * 16;
  }
  ensureUploaded() {
    // The nearby scenery arrives in the same first capture as the fleet. Upload
    // the assembled tables once, including when the warm view contains no donors.
    this.geometry.upload(false, this.renderer);
    this.tiles.upload();
    this.renderer?.initTexture(this.geometry.node.value);
    this.renderer?.initTexture(this.tiles.node.value);
  }
  sample(origin: Node, direction: Node) {
    return trace(
      origin,
      direction,
      this.geometry.node,
      this.frames.node,
      this.tiles.node,
      this.count,
      this.blockerStart,
    );
  }
  add(parts: RayPart[]) {
    this.clearNeighborhood();
    for (const part of parts) this.statics.set(part, []);
  }
  remove(parts: RayPart[]) {
    this.clearNeighborhood();
    for (const part of parts) this.statics.delete(part);
  }
  private bounds(source: Mesh) {
    if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
    return source.geometry.boundingBox!;
  }
  private findScenery(region: Box3, out: Placement[]) {
    for (const [part, placements] of this.statics) {
      const source = part.source;
      if (source instanceof InstancedMesh) {
        let rootBounds = this.largeBounds.get(source);
        if (!rootBounds) {
          if (!source.boundingBox) source.computeBoundingBox();
          rootBounds = source.boundingBox!.clone().applyMatrix4(source.matrixWorld);
          this.largeBounds.set(source, rootBounds);
        }
        if (!rootBounds.intersectsBox(region) || !source.count) continue;
        let index = this.cells.get(source);
        if (!index) {
          const bins = new Map<string, number[]>();
          let radius = 0;
          if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
          const sphere = source.geometry.boundingSphere!,
            center = new Vector3();
          for (let i = 0; i < source.count; i++) {
            source.getMatrixAt(i, temp);
            temp.premultiply(source.matrixWorld);
            center.copy(sphere.center).applyMatrix4(temp);
            radius = Math.max(radius, sphere.radius * temp.getMaxScaleOnAxis());
            const key = Math.floor(center.x / 16) + ',' + Math.floor(center.z / 16);
            const bin = bins.get(key);
            if (bin) bin.push(i);
            else bins.set(key, [i]);
          }
          index = { bins, radius };
          this.cells.set(source, index);
        }
        const { bins, radius } = index,
          local = this.bounds(source);
        for (
          let x = Math.floor((region.min.x - radius) / 16);
          x <= Math.floor((region.max.x + radius) / 16);
          x++
        ) {
          for (
            let z = Math.floor((region.min.z - radius) / 16);
            z <= Math.floor((region.max.z + radius) / 16);
            z++
          ) {
            for (const i of bins.get(x + ',' + z) ?? []) {
              source.getMatrixAt(i, temp);
              temp.premultiply(source.matrixWorld);
              if (box.copy(local).applyMatrix4(temp).intersectsBox(region)) {
                out.push({ part, matrix: temp.clone(), bounds: box.clone() });
              }
            }
          }
        }
        continue;
      } else if (!placements.length) {
        placements.push({
          part,
          matrix: source.matrixWorld,
          bounds: this.bounds(source).clone().applyMatrix4(source.matrixWorld),
        });
      }
      for (const place of placements) if (place.bounds.intersectsBox(region)) out.push(place);
    }
  }
  private collectStatic(region: Box3, out: Placement[]) {
    if (!this.neighborhood.containsBox(region)) {
      // Only immutable scenery goes in this conservative cache. Every frame
      // tests its live visibility and precise bounds against the current ray region.
      this.neighborhood.copy(region).expandByScalar(1);
      this.localScenery = [];
      this.findScenery(this.neighborhood, this.localScenery);
    }
    for (const p of this.localScenery) {
      if (
        p.bounds.intersectsBox(region) &&
        p.part.proxy.visible &&
        !p.part.ancestors?.some((o) => !o.visible)
      ) {
        out.push(p);
      }
    }
  }
  update(pane: Mesh, parts: RayPart[]) {
    const region = new Box3(),
      chosen: Placement[] = [];
    for (const part of parts) {
      if (!part.proxy.visible || !part.proxy.userData.windshieldDonor) continue;
      const geometry = this.liveGeometry(part);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const defined = geometry.boundingBox!.clone().applyMatrix4(part.source.matrixWorld);
      region.union(defined);
      chosen.push({ part, matrix: part.source.matrixWorld, bounds: defined, geometry });
    }
    if (!chosen.length) {
      this.count.value = 0;
      return;
    }
    region.union(box.copy(this.bounds(pane)).applyMatrix4(pane.matrixWorld));
    region.intersect(box.expandByScalar(14.01));
    for (const part of parts) {
      if (!part.proxy.visible || part.proxy.userData.windshieldDonor) continue;
      const geometry = this.liveGeometry(part);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const b = geometry.boundingBox!.clone().applyMatrix4(part.source.matrixWorld);
      if (region.intersectsBox(b))
        chosen.push({ part, matrix: part.source.matrixWorld, bounds: b, geometry });
    }
    this.collectStatic(region, chosen);
    this.geometry.retain(chosen);
    const frame = this.frames;
    frame.length = 0;
    const records: { addr: number; place: Placement }[] = [];
    const visit = (items: Placement[]) => {
      const world = new Box3();
      for (const item of items) world.union(item.bounds);
      const start = frame.put(world.min.x, world.min.y, world.min.z, 0);
      frame.put(world.max.x, world.max.y, world.max.z, -1);
      if (items.length === 1) records.push({ addr: start, place: items[0] });
      else {
        const size = world.getSize(new Vector3()),
          axis = size.x > size.y && size.x > size.z ? 'x' : size.z > size.y ? 'z' : 'y';
        items.sort(
          (a, b) => a.bounds.min[axis] + a.bounds.max[axis] - (b.bounds.min[axis] + b.bounds.max[axis]),
        );
        const mid = items.length >>> 1;
        visit(items.slice(0, mid));
        visit(items.slice(mid));
      }
      frame.data[start * 4 + 3] = frame.length;
    };
    visit(chosen.filter((p) => p.part.proxy.userData.windshieldDonor));
    this.blockerStart.value = frame.length;
    const blockers = chosen.filter((p) => !p.part.proxy.userData.windshieldDonor);
    if (blockers.length) visit(blockers);
    this.count.value = frame.length;
    for (const { addr, place } of records) {
      const { part, matrix } = place,
        surface = (part.proxy.userData.windshieldDonor ? part.proxy.material : part.source.material) as Paint;
      const { start, end } = this.triangleRange(place.geometry ?? part.source.geometry);
      frame.data[(addr + 1) * 4 + 3] = frame.length;
      const e = inverse.copy(matrix).invert().elements;
      for (let row = 0; row < 3; row++) frame.put(e[row], e[4 + row], e[8 + row], e[12 + row]);
      const side = surface.side ?? DoubleSide;
      frame.put(start, end, side, part.proxy.userData.windshieldDonor ? 1 : 0);
      const c = surface.color ?? white;
      frame.put(c.r, c.g, c.b, surface.isMeshBasicMaterial ? -1 : surface.metalness ?? 0);
      const t = surface.map,
        needColor = part.proxy.userData.windshieldDonor;
      frame.put(
        needColor || surface.alphaTest ? this.tiles.get(t) : 0,
        surface.alphaTest ? this.tiles.get(surface.alphaMap) : 0,
        surface.alphaTest,
        needColor && surface.metalness ? this.tiles.get(surface.metalnessMap) : 0,
      );
      const uv = t ?? surface.alphaMap;
      frame.put(uv?.repeat.x ?? 1, uv?.repeat.y ?? 1, uv?.offset.x ?? 0, uv?.offset.y ?? 0);
      const metalUV = needColor && surface.metalness && surface.metalnessMap;
      if (metalUV) frame.put(metalUV.repeat.x, metalUV.repeat.y, metalUV.offset.x, metalUV.offset.y);
    }
    this.geometry.upload(false, this.renderer);
    frame.upload(true);
    this.tiles.upload();
    this.stats.posedUploadBytes = this.geometry.posedUploadBytes;
    this.stats.posedStagingTextureBytes = this.geometry.stagedPoseBytes;
    this.stats.placements = chosen.length;
    this.stats.geometryBytes = this.geometry.length * 16;
    this.stats.frameBytes = frame.length * 16;
    this.stats.reservedFrameBytes = frame.data.byteLength;
    this.stats.reservedGeometryBytes = this.geometry.data.byteLength;
  }
  dispose() {
    this.geometry.dispose();
    this.frames.dispose();
    this.tiles.dispose();
    this.clearNeighborhood();
    this.statics.clear();
    this.cells = new WeakMap();
    this.largeBounds = new WeakMap();
  }
}
