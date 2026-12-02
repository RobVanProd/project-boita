import { ThinLeafMaterial } from '../../src/vegetation/material';
import { oakReceiverControl } from './oak-receiver-control';
import { oakAtlasControl } from './oak-atlas-control';
import {
  Box3,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  TextureLoader,
  Vector3,
} from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { dFdx, dFdy, float, mix, positionLocal, smoothstep, texture, uv, vec4 } from 'three/tsl';
import getAlphaHashThreshold from 'three/src/nodes/functions/material/getAlphaHashThreshold.js';
import { exportFixture } from './export';
import { prepareLitScan } from './oak-optics';
import { VERGE_OAK } from '../../src/world/layout';
import type { Atmosphere } from '../../src/atmosphere/environment';
import type { CoastalIrradiance } from '../../src/atmosphere/irradiance';
import { WEATHER } from '../../src/atmosphere/environment';

// Freeze the same planted vertices that feed the native shadow and velocity passes.
// The native photographs retain the live material and its normal transform.
function frozenMesh(object: InstancedMesh, wind: number, time: number) {
  const matrix = new Matrix4();
  object.getMatrixAt(0, matrix);
  matrix.premultiply(object.matrixWorld);
  const g = object.geometry.clone();
  g.applyMatrix4(matrix);
  const p = g.attributes.position,
    bend = g.attributes.bend;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      b = bend.getX(i),
      along = -0.92 * x + 0.38 * z,
      across = 0.38 * x + 0.92 * z;
    const gust =
      0.36 * Math.sin(along * 0.16 - time * 0.91) +
      0.22 * Math.sin(along * 0.053 + across * 0.073 - time * 0.36) +
      0.48;
    const d =
      (gust * b * b * 0.245 + Math.sin(along * 1.35 + y * 0.7 - time * 3.4) * b * 0.026) * wind;
    p.setXYZ(i, x - 0.92 * d, y, z + 0.38 * d);
  }
  g.deleteAttribute('bend');
  const src = g.attributes.color,
    colors = new Float32Array(4 * p.count),
    tint = new Color(1, 1, 1);
  if (object.instanceColor) object.getColorAt(0, tint);
  for (let i = 0; i < p.count; i++) {
    colors[4 * i] = (src?.getX(i) ?? 1) * tint.r;
    colors[4 * i + 1] = (src?.getY(i) ?? 1) * tint.g;
    colors[4 * i + 2] = (src?.getZ(i) ?? 1) * tint.b;
    colors[4 * i + 3] = 1;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 4));
  const m = new Mesh(g.index ? g.toNonIndexed() : g, object.material);
  m.name = object.name;
  return m;
}

type Scale = 'close' | 'mid' | 'crown';
type StudioApi = {
  stopLoop(): void;
  scene: Scene;
  camera: PerspectiveCamera;
  atmosphere: Atmosphere;
  field: CoastalIrradiance;
  pipeline: { screenLight: { aoIntensity: { value: number } } | null; resetHistory(): void };
};
export async function installOakStudy(api: StudioApi, windClock: (time: number) => void, framingHeight?: number, released = false) {
  api.stopLoop();
  const { scene, camera, atmosphere, pipeline } = api;
  let shadowStudy = new URLSearchParams(location.search).get('oakShadow');
  const releasedCascades=atmosphere.csm.lights.map(light=>({normalBias:light.shadow!.normalBias,bias:light.shadow!.bias}));
  const releasedMode=atmosphere.csm.mode;
  const shadowReceipt = () => atmosphere.csm.lights.map(light => {
    const sh = light.shadow;
    if (!sh) throw Error('Missing cascade');
    return { normalBias: sh.normalBias, depthBias: sh.bias,
      worldTexel: (sh.camera.right-sh.camera.left)/sh.mapSize.width,
      depthRange: sh.camera.far-sh.camera.near };
  });
  const updateShadowStudy=() => {
    if(shadowStudy === null)return;
    if(shadowStudy !== 'near-texel' || atmosphere.csm.lights.length !== 3) throw Error('Unrecognised cascade study');
    atmosphere.csm.mode='logarithmic';
    atmosphere.csm.updateFrustums();
    shadowReceipt().forEach((r, i) => {
      const shadow=atmosphere.csm.lights[i].shadow!;
      shadow.normalBias=.5*r.worldTexel;
      shadow.bias=-.25*r.worldTexel/r.depthRange;
    });
  };
  function setNearShadow(enabled:boolean) {
    shadowStudy=enabled?'near-texel':null;
    if(enabled){updateShadowStudy();return;}
    atmosphere.csm.mode=releasedMode;atmosphere.csm.updateFrustums();
    atmosphere.csm.lights.forEach((light,i)=>Object.assign(light.shadow!,releasedCascades[i]));
  }
  window.__BIOTA__.setTime(42);
  windClock(42);
  windClock(42);
  scene.updateMatrixWorld(true);
  let leaves: InstancedMesh;
  if (released) {
    const wood = scene.getObjectByName('Coastal vegetation')?.children.find(
      o => o instanceof InstancedMesh && o.name === 'Coastal live oak: wood' && o.geometry.userData.scaffoldTriangles);
    const spray = wood?.parent?.children.find(o => o instanceof InstancedMesh && o.name === 'Coastal live oak: leaves' &&
      o.geometry.userData.stationSprigs && o.count === 1 && Math.abs(o.instanceMatrix.array[14] - VERGE_OAK.z) < .001);
    if (!(spray instanceof InstancedMesh) || !spray.material.map?.image?.width) throw Error('Missing released oak sprigs');
    leaves = spray;
  } else leaves = await prepareLitScan(scene, api.field);
  const sheetControl = new URLSearchParams(location.search).get('oakSheet');
  if(released && sheetControl !== null){
    if(!(leaves.material instanceof ThinLeafMaterial)) throw Error("Missing station thin-leaf receiver");
    leaves.material.diffuseSheet=sheetControl === '1';leaves.material.needsUpdate=true;
  }
  const group = leaves.parent;
  if (!group) throw Error('Oak is detached');
  const found = group.children.find(
    (o) =>
      o instanceof InstancedMesh &&
      o.name === 'Coastal live oak: wood' &&
      (!released || o.geometry.userData.scaffoldTriangles) &&
      o.count === 1 &&
      Math.abs(o.instanceMatrix.array[14] - VERGE_OAK.z) < 0.001,
  );
  if (!(found instanceof InstancedMesh)) throw Error('Missing paired bark geometry');
  const wood = found;
  const spray = leaves.material instanceof ThinLeafMaterial ? leaves.material.map : null;
  const fitted = spray?.mipmaps;
  function setSprigMipMode(corrected:boolean) {
    if(!spray || !fitted?.length) throw Error("Missing authored spray mip chain");
    spray.mipmaps = corrected ? fitted : [];
    spray.generateMipmaps = !corrected;
    spray.needsUpdate = true;
    api.pipeline.resetHistory();
  }
  let footprintNode: ThinLeafMaterial['alphaTestNode']=null;
  async function setSprigFilter(mode:'raw'|'fitted'|'footprint') {
    const mat=leaves.material;
    if(!(mat instanceof ThinLeafMaterial) || !spray) throw Error('Expected registered photographic sprigs');
    setSprigMipMode(mode!=='raw');
    if(mode!=='footprint' || footprintNode){
      mat.alphaTestNode=mode==='footprint'?footprintNode:null;
      mat.needsUpdate=true;
      return;
    }
    const pic=await new TextureLoader().loadAsync('/trial-sprig-coverage.png');
    const baseImage = spray.image as HTMLImageElement;
    if(pic.image.width!==baseImage.width || pic.image.height!==baseImage.height)
      throw Error('Footprint map does not match the released atlas');
    pic.wrapS=spray.wrapS;pic.wrapT=spray.wrapT;pic.anisotropy=spray.anisotropy;
    const st=uv().mul(baseImage.width),u=dFdx(st),v=dFdy(st);
    const major=u.length().max(v.length()).max(.00001);
    const minor=u.x.mul(v.y).sub(u.y.mul(v.x)).abs().div(major);
    const footprint=minor.max(major.div(spray.anisotropy));
    const base=texture(spray).a.greaterThan(mat.alphaTest).select(float(1),float(0));
    const probability=mix(base,texture(pic).r,smoothstep(1,4,footprint));
    const present=probability.greaterThan(getAlphaHashThreshold(positionLocal));
    mat.alphaTestNode=footprintNode=present.select(float(-1),float(2));
    mat.needsUpdate=true;
  }
  if(new URLSearchParams(location.search).get('oakFootprint')==='1')await setSprigFilter('footprint');
  const street = new URLSearchParams(location.search).get('oakStreet')==='1';
  if (!street) {
    for (const o of scene.children) if (o instanceof Group && o !== group) o.visible = false;
    for (const o of group.children) if (o !== wood && o !== leaves) o.visible = false;
  }
  const matrix = new Matrix4();
  wood.getMatrixAt(0, matrix);
  matrix.premultiply(wood.matrixWorld);
  const root = new Vector3().setFromMatrixPosition(matrix);
  const bounds = new Box3().setFromObject(leaves, true).union(new Box3().setFromObject(wood, true));
  const h = framingHeight ?? bounds.max.y - root.y;
  const stand = new Mesh(
    new PlaneGeometry(160, 160).rotateX(-Math.PI / 2).translate(root.x, root.y - 0.001, root.z),
    new MeshStandardMaterial({ color: new Color(0.18, 0.18, 0.18), roughness: 1 }),
  );
  stand.name = stand.material.name = 'Oak study | 18 percent diffuse ground';
  stand.receiveShadow = true;
  if(!street) {
    scene.add(stand);
    scene.fog = null;
    Reflect.set(scene, 'fogNode', null);
  }
  const authored = wood.material;
  if (!(authored instanceof MeshStandardNodeMaterial))
    throw Error('Unexpected native bark material');
  const stock = new MeshStandardNodeMaterial({
    color: authored.color.clone(),
    map: authored.map,
    normalMap: authored.normalMap,
    normalScale: authored.normalScale.clone(),
    roughnessMap: authored.roughnessMap,
    vertexColors: authored.vertexColors,
    roughness: authored.roughness,
    metalness: authored.metalness,
    side: authored.side,
  });
  stock.name = 'Oak study | stock bark';
  stock.positionNode = authored.positionNode;
  const neutral = new MeshStandardNodeMaterial({
    color: new Color(0.18, 0.18, 0.18),
    roughness: 1,
    metalness: 0,
  });
  neutral.name = 'Oak study | neutral diffuse bark';
  neutral.positionNode = authored.positionNode;
  function materials(mode: string) {
    if (!['authored', 'stock', 'neutral'].includes(mode)) throw Error('Unrecognised bark');
    wood.material = mode === 'authored' ? authored : mode === 'stock' ? stock : neutral;
    pipeline.resetHistory();
  }
  function setCamera(light: string, scale: Scale, orbit = 0) {
    const front = new Vector3(WEATHER.noon.sun[0], 0, WEATHER.noon.sun[2]).normalize();
    if (light !== 'front') front.negate();
    front.applyAxisAngle(new Vector3(0, 1, 0), orbit);
    const heights = { close: 0.21, mid: 0.32, crown: 0.49 };
    const distances = { close: 0.19, mid: 0.69, crown: 1.97 };
    const target = root.clone().add(new Vector3(0, h * heights[scale], 0));
    const eye = target.clone().addScaledVector(front, h * distances[scale]);
    eye.y -= h * (scale === 'crown' ? 0.09 : scale === 'mid' ? 0.065 : 0.025);
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.fov = 40;
    camera.aspect = 16 / 9;
    camera.near = 0.05;
    camera.far = 350;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    updateShadowStudy();
    return {
      eye: eye.toArray(),
      target: target.toArray(),
      fov: camera.fov,
      camera: camera.matrixWorld.toArray(),
      projection: camera.projectionMatrix.toArray(),
    };
  }
  function setAO(enabled: boolean) {
    if (!pipeline.screenLight) throw Error('Screen AO unavailable on this profile');
    pipeline.screenLight.aoIntensity.value = enabled ? 1 : 0;
    pipeline.resetHistory();
  }
  function beginFoliageMatte(invert=false) {
    if (!(leaves.material instanceof ThinLeafMaterial)) throw Error('Expected photographed oak material');
    const leafSource=leaves.material, woodSource=wood.material, groundSource=stand.material;
    const skyVisible=atmosphere.sky.visible, originalBackground=scene.background;
    const white=new MeshBasicNodeMaterial({map:leafSource.map,side:leafSource.side,
      alphaTest:leafSource.alphaTest,alphaToCoverage:leafSource.alphaToCoverage});
    white.alphaTestNode=leafSource.alphaTestNode;
    white.positionNode=leafSource.positionNode;
    const leafValue=invert?0:1, blockValue=1-leafValue;
    white.outputNode=vec4(leafValue,leafValue,leafValue,1);
    const blocker=new MeshBasicNodeMaterial({side:authored.side});
    blocker.positionNode=authored.positionNode;
    blocker.outputNode=vec4(blockValue,blockValue,blockValue,1);
    const groundBlack=new MeshBasicNodeMaterial({color:0});
    groundBlack.outputNode=vec4(blockValue,blockValue,blockValue,1);
    leaves.material=white;wood.material=blocker;stand.material=groundBlack as unknown as MeshStandardMaterial;
    atmosphere.sky.visible=false;scene.background=new Color(blockValue,blockValue,blockValue);
    pipeline.resetHistory();
    return () => {
      leaves.material=leafSource;wood.material=woodSource;stand.material=groundSource;
      atmosphere.sky.visible=skyVisible;scene.background=originalBackground;
      white.dispose();blocker.dispose();groundBlack.dispose();
      pipeline.resetHistory();
    };
  }
  return {
    wood,
    leaves,
    stand,
    root: root.toArray(),
    bounds: [bounds.min.toArray(), bounds.max.toArray()],
    materials,
    setCamera,
    setAO,
    setSprigMipMode,
    setSprigFilter,
    shadowReceipt,
    setNearShadow,
    beginFoliageMatte,
    receiverControl: () => oakReceiverControl(wood,authored,atmosphere.state.weather),
    atlasControl: (geometry:string) => oakAtlasControl(wood,authored,atmosphere,geometry,street),
    async export(save: Parameters<typeof exportFixture>[4]) {
      const fixture = new Group(),
        w = frozenMesh(wood, atmosphere.state.wind, 42),
        l = frozenMesh(leaves, atmosphere.state.wind, 42);
      const ground = new Mesh(stand.geometry.toNonIndexed(), stand.material);
      ground.name = stand.name;
      fixture.add(w, l, ground);
      const audit = {
        time: 42,
        weather: atmosphere.state.weather,
        wind: atmosphere.state.wind,
        root: root.toArray(),
        instance: matrix.toArray(),
        triangles: [w, l, ground].map((m) => m.geometry.attributes.position.count / 3),
      };
      try {
        return await exportFixture(fixture, camera, atmosphere, audit, save);
      } finally {
        for (const m of [w, l, ground]) m.geometry.dispose();
      }
    },
  };
}
