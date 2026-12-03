import {
  Box3, BoxGeometry, Camera, DataTexture, LinearFilter, Matrix4, Mesh, NearestFilter,
  NoColorSpace, RGBAFormat, SRGBColorSpace, UnsignedByteType, Vector2, Vector3,
} from 'three/webgpu';
import {
  cameraPosition, cameraProjectionMatrix, Fn, modelViewMatrix, modelWorldMatrixInverse,
  positionGeometry, texture, textureLoad, transformNormalToView, uniform, vec2, vec4, wgsl, wgslFn,
} from 'three/tsl';
import { ThinLeafMaterial } from '../../src/vegetation/material';

type Triple = [number, number, number];
type Frame = { index: number; column: number; row: number; N: Triple; U: Triple; V: Triple };
type OakForm = {
  center: Triple; halfExtent: number; depthExtent: number;
  colorRawGzip: string; geometryRawGzip: string; positionSha256: string; indicesSha256: string;
  files: Record<string, { decodedSha256: string }>;
};
type Specimen = { id: string; form: string; instanceMatrix: number[]; root: Triple };
export type AtlasManifest = {
  version: number; source: string; width: number; height: number;
  tileSize: number; columns: number; rows: number;
  frames: Frame[]; forms: Record<string, OakForm>; specimens: Specimen[];
};

export async function sha256(data: BufferSource) {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function loadOakAtlas(base: string) {
  const manifestURL = new URL('manifest.json', new URL(base, location.href));
  const response = await fetch(manifestURL);
  if (!response.ok) throw Error('Oak atlas manifest request failed');
  const manifest = await response.json() as AtlasManifest;
  if (manifest.version !== 1 || manifest.width !== manifest.columns * manifest.tileSize ||
      manifest.height !== manifest.rows * manifest.tileSize ||
      manifest.frames.length !== manifest.columns * manifest.rows) {
    throw Error('Unrecognized oak atlas layout');
  }
  async function load(form: OakForm, name: string, color: boolean) {
    const file = await fetch(new URL(name, manifestURL));
    if (!file.ok || !file.body) throw Error('Unable to read oak atlas layer ' + name);
    const uncompressed = file.headers.get('content-encoding') === 'gzip'
      ? file.body : file.body.pipeThrough(new DecompressionStream('gzip'));
    const raw = new Uint8Array(await new Response(uncompressed).arrayBuffer());
    if (raw.length !== manifest.width * manifest.height * 4 || await sha256(raw) !== form.files[name]?.decodedSha256) {
      throw Error('Incorrect oak atlas layer bytes ' + name);
    }
    const map = new DataTexture(raw, manifest.width, manifest.height, RGBAFormat, UnsignedByteType);
    map.name = name;
    map.colorSpace = color ? SRGBColorSpace : NoColorSpace;
    map.magFilter = color ? LinearFilter : NearestFilter;
    map.minFilter = map.magFilter;
    map.flipY = false;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    return map;
  }
  const pairs = await Promise.all(Object.entries(manifest.forms).map(async ([key, form]) => {
    const [color, geometry] = await Promise.all([load(form, form.colorRawGzip, true), load(form, form.geometryRawGzip, false)]);
    return [key, { color, geometry }] as const;
  }));
  return { manifest, layers: new Map(pairs) };
}

const planeUV = wgsl('fn oakPlaneUV(p: vec3f, right: vec3f, up: vec3f, extent: f32) -> vec2f {\n' +
  '  return vec2f(dot(p,right), -dot(p,up)) / (2.0 * extent) + 0.5;\n' +
  '}');
const surfaceAt = wgsl('fn oakSurfaceAt(p: vec3f, right: vec3f, up: vec3f, extent: f32,' +
  ' atlas: texture_2d<f32>, color: texture_2d<f32>, tile: vec2i, size: i32, cutoff: f32) -> vec2f {\n' +
  '  let uv = oakPlaneUV(p,right,up,extent);\n' +
  '  if (any(uv < vec2f(0.0)) || any(uv >= vec2f(1.0))) { return vec2f(0.0,-1.0); }\n' +
  '  let address = tile + vec2i(uv * f32(size));\n' +
  '  if (textureLoad(color,address,0).a < cutoff) { return vec2f(0.0,-1.0); }\n' +
  '  let bytes = round(textureLoad(atlas,address,0).ba * 255.0);\n' +
  '  return vec2f((bytes.x * 256.0 + bytes.y) / 65535.0 * 2.0 - 1.0,1.0);\n' +
  '}', [planeUV]);

const rayHit = wgslFn(`
fn oakRayHit(eye: vec3f, proxy: vec3f, center: vec3f, boundsMin: vec3f, boundsMax: vec3f,
  right: vec3f, up: vec3f, axis: vec3f, extent: f32, depthExtent: f32,
  atlas: texture_2d<f32>, color: texture_2d<f32>, tile: vec2i, size: i32, march: f32, cutoff: f32) -> vec4f {
  let ray = normalize(proxy - eye);
  if (march < 0.5) {
    let along = dot(center - eye, axis) / dot(ray, axis);
    let hit = eye + ray * along;
    let sample = oakSurfaceAt(hit - center,right,up,extent,atlas,color,tile,size,cutoff);
    return vec4f(hit, sample.y);
  }

  // Work near the object rather than subtracting two long, nearly equal ray distances.
  // Proxy is the visible face of the enclosing box.
  let inverse = select(vec3f(-1.0), vec3f(1.0), ray >= vec3f(0.0)) / max(abs(ray), vec3f(1e-7));
  let far = max((boundsMin - proxy) * inverse, (boundsMax - proxy) * inverse);
  let end = max(0.0, min(far.x, min(far.y, far.z)));
  let localProxy = proxy - center;
  var previous = 0.0;
  for (var i = 0; i <= 24; i++) {
    let t = end * f32(i) / 24.0;
    let p = localProxy + ray * t;
    let sample = oakSurfaceAt(p,right,up,extent,atlas,color,tile,size,cutoff);
    if (sample.y > 0.0 && dot(p,axis) <= sample.x * depthExtent) {
      var lo = previous;
      var hi = t;
      for (var j = 0; j < 4; j++) {
        let mid = (lo + hi) * 0.5;
        let point = localProxy + ray * mid;
        let inner = oakSurfaceAt(point,right,up,extent,atlas,color,tile,size,cutoff);
        if (inner.y > 0.0 && dot(point,axis) <= inner.x * depthExtent) { hi = mid; }
        else { lo = mid; }
      }
      return vec4f(proxy + ray * hi, 1.0);
    }
    previous = t;
  }
  return vec4f(proxy, -1.0);
}
`, [surfaceAt]);

const decodeNormal = wgslFn(`
fn oakDecodeNormal(rg: vec2f) -> vec3f {
  var n = vec3f(rg * 2.0 - 1.0, 0.0);
  n.z = 1.0 - abs(n.x) - abs(n.y);
  n = vec3f(n.xy + select(vec2f(1.0), vec2f(-1.0), n.xy >= vec2f(0.0)) * max(-n.z,0.0), n.z);
  return normalize(n);
}
`);

export function makeOakDepthProxy(
  atlas: Awaited<ReturnType<typeof loadOakAtlas>>, specimen: Specimen, sourceBounds: Box3,
) {
  const { manifest } = atlas;
  const form = manifest.forms[specimen.form];
  const layer = atlas.layers.get(specimen.form);
  if (!form || !layer) throw Error('Unknown form for ' + specimen.id);
  const bounds = sourceBounds.clone().expandByScalar(.02);
  const size = bounds.getSize(new Vector3());
  const center = new Vector3().fromArray(form.center);
  const tile = uniform(new Vector2());
  const right = uniform(new Vector3());
  const up = uniform(new Vector3());
  const axis = uniform(new Vector3());
  const march = uniform(1);
  const cutoff = uniform(.35);
  const atlasTexture = texture(layer.geometry);
  const colorTexture = texture(layer.color);
  const material = new ThinLeafMaterial({ roughness: .84, metalness: 0, ior: 1.46, specularIntensity: .65 }, .00023);
  material.name = 'Trial oak crown with sampled depth';
  material.diffuseSheet = true;

  const cameraLocal = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
  const proxy = positionGeometry.toVarying('oakProxySurface');
  const hit = Fn(() => {
    const result = rayHit({
      eye: cameraLocal, proxy, center: uniform(center), boundsMin: uniform(bounds.min), boundsMax: uniform(bounds.max),
      right, up, axis, extent: uniform(form.halfExtent), depthExtent: uniform(form.depthExtent),
      atlas: atlasTexture, color: colorTexture, tile: tile.convert('ivec2'),
      size: uniform(manifest.tileSize).convert('int'), march, cutoff,
    }).toVar();
    result.w.lessThan(0).discard();
    return result.xyz;
  })().toVar('oakSurfaceHit');
  const local = hit.sub(uniform(center));
  // The top atlas row is +up in the baked frame.
  const pixel = right.dot(local).toVar('oakHorizontal');
  const vertical = up.dot(local).negate();
  const uv = new Vector2(manifest.width, manifest.height);
  const tileMax = manifest.tileSize - .5;
  const plane = vec2(pixel, vertical).div(2 * form.halfExtent).add(.5);
  const address = plane.mul(manifest.tileSize).clamp(.5, tileMax).add(tile).div(uniform(uv));
  material.colorNode = colorTexture.sample(address).rgb;
  material.normalNode = transformNormalToView(decodeNormal({ rg: textureLoad(atlasTexture, address.mul(uniform(uv)).floor().convert('ivec2')).rg }));
  material.depthNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(hit, 1))).toVar();
    return clip.z.div(clip.w);
  })();

  const geometry = new BoxGeometry(size.x, size.y, size.z);
  geometry.translate(...bounds.getCenter(new Vector3()).toArray());
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Oak depth trial ' + specimen.id;
  mesh.matrix.fromArray(specimen.instanceMatrix);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrixWorld(true);
  mesh.receiveShadow = true;
  const basis = manifest.frames.map(frame => new Vector3().fromArray(frame.N));
  const inverse = new Matrix4().copy(mesh.matrix).invert();
  const direction = new Vector3();
  function update(camera: Camera, mode: 'flat' | 'depth', threshold = .35) {
    camera.getWorldPosition(direction).applyMatrix4(inverse).sub(center).normalize();
    let index = 0;
    for (let i = 1; i < basis.length; i++) {
      if (basis[i].dot(direction) > basis[index].dot(direction)) index = i;
    }
    const frame = manifest.frames[index];
    tile.value.set(frame.column * manifest.tileSize, frame.row * manifest.tileSize);
    right.value.fromArray(frame.U);
    up.value.fromArray(frame.V);
    axis.value.copy(basis[index]);
    march.value = Number(mode === 'depth');
    cutoff.value = threshold;
    return frame.index;
  }
  return { mesh, update };
}
