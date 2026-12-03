/**
 * Native Dawn render-to-texture diagnostic. No browser, browser flags, or DOM UI.
 * Offline correctness diagnostic. Frame rate and browser performance are unmeasured.
 * BIOTA_VULKAN_ICD may select an existing native Vulkan ICD for this process only.
 */
import { create, globals } from 'webgpu';
import { createCanvas, loadImage, ImageData } from '@napi-rs/canvas';
import { PNG } from 'pngjs';
import { existsSync } from 'node:fs';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Texture, Material, Mesh, TextureLoader } from 'three';
import type { PresetId, Weather, WorldSystem } from '../src/core/types';
import { getRenderProfile, isRenderQuality } from '../src/renderer/render-profile';
import { classifyAdapter } from '../src/tools/validation';
import { separateCutoutShadows } from '../src/renderer/shadow-overrides';
import { parseSavedFrameNumbers, readFrame, type FrameReadback } from './frame-selection';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Map(process.argv.slice(2).map((value) => {
  const [name, ...rest] = value.replace(/^--/, '').split('='); return [name, rest.length ? rest.join('=') : 'true'];
}));
const width = Number(args.get('width') ?? 960), height = Number(args.get('height') ?? 540);
const preset = (args.get('preset') ?? 'V3') as PresetId;
const weather = (args.get('weather') ?? 'sunset') as Weather;
const skyOnly = args.has('sky-only');
const quality = args.get('quality') ?? (skyOnly ? 'inspection' : 'high');
if (!isRenderQuality(quality)) throw new Error('--quality must be high, inspection or mobile.');
const profile = getRenderProfile(quality);
const time = Number(args.get('time') ?? 42);
const frames = Number(args.get('frames') ?? 3);
const warmupFrames = Number(args.get('warmup-frames') ?? 0);
const motionStep = Number(args.get('motion-step') ?? 0);
const saveFrames = args.has('save-frames');
const smoke = args.has('smoke');
if (![width, height, frames].every((n) => Number.isInteger(n) && n > 0) || !Number.isInteger(warmupFrames) || warmupFrames < 0 || !Number.isFinite(time) || !Number.isFinite(motionStep) || motionStep < 0) throw new Error('Invalid dimensions, frame counts, time or motion step.');
const savedFrameNumbers = parseSavedFrameNumbers(args.get('save-at'), frames);
const selectedFrames = new Set(savedFrameNumbers);
const output = path.resolve(args.get('out') ?? path.join(repository, 'bench/results/native-software', `${preset}-${weather}-${quality}`));
await mkdir(output, { recursive: true });
const errors: string[] = [], warnings: string[] = [];
const started = Date.now();
let commit = 'uncommitted';
let sourceDirty: boolean | null = null;
try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim(); } catch {}
try { sourceDirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: repository, encoding: 'utf8' }).trim()); } catch {}
const sourceHashes: Record<string, string> = {};
async function hashSource(directory: string) {
  for (const entry of await readdir(path.join(repository, directory), { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    // Captures are outputs, not harness source; hashing them would include this
    // run's changing checkpoint and report a false source mutation on every run.
    if (relative === path.join('bench', 'results')) continue;
    if (entry.isDirectory()) await hashSource(relative);
    else sourceHashes[relative] = createHash('sha256').update(await readFile(path.join(repository, relative))).digest('hex');
  }
}
async function captureSourceHashes() {
  // A fresh key set is essential: deleted source files must not survive the scan.
  for (const filename of Object.keys(sourceHashes)) delete sourceHashes[filename];
  await hashSource('src');
  await hashSource('bench');
  for (const filename of ['package.json', 'package-lock.json', 'assets/materials.json', 'public/assets/vehicles/carconcept/asset-manifest.json', 'public/assets/vegetation/island_tree_02/asset-manifest.json']) {
    sourceHashes[filename] = createHash('sha256').update(await readFile(path.join(repository, filename))).digest('hex');
  }
}
await captureSourceHashes();
const nativeBackend = process.platform === 'win32' && !process.env.BIOTA_VULKAN_ICD ? 'd3d12' : 'vulkan';
const metadata: Record<string, unknown> = {
  evidenceClass: 'NATIVE_GPU_CORRECTNESS_DIAGNOSTIC', hardwareGate: 'BLOCKED', parity: 'UNVERIFIED',
  nativeApi: 'Dawn node-webgpu 0.6.2 / ' + nativeBackend, browser: null, commit, sourceDirty, sourceHashes,
  width, height, internalWidth: width, internalHeight: height, preset, weather, quality, diagnostic: args.has('diagnostic'), time, frames, warmupFrames, skyOnly, motionStep, saveFrames,
  renderProfile: profile,
  profileSelectionReason: args.has('quality') ? 'explicit-cli' : skyOnly ? 'sky-only-default' : 'default-high',
  savedFrameNumbers, savedFrameNumberMeaning: 'One-based captured sequence frame numbers, excluding warm-up. --save-frames additionally saves every frame.',
  shaderErrors: errors, warnings, realtimePerformance: null,
  textureAdaptation: 'Same JPEG bytes decoded to RGBA DataTextures; same procedural Canvas2D drawing executed with native Skia then uploaded as RGBA DataTextures. No HTML image/canvas GPU imports.',
};
// A native process may be terminated externally before finally runs. Keep an
// explicitly incomplete checkpoint so a killed render cannot look like evidence
// that was never attempted, or like a successfully completed capture.
const checkpoint = async (stage: string) => {
  metadata.status = 'INCOMPLETE'; metadata.stage = stage;
  metadata.elapsedWallSeconds = (Date.now() - started) / 1000;
  await writeFile(path.join(output, 'diagnostics.json'), JSON.stringify(metadata, null, 2));
};
await checkpoint('initializing native adapter');
const consoleError = console.error.bind(console), consoleWarn = console.warn.bind(console);
console.error = (...values: unknown[]) => { const s = values.map(String).join(' '); errors.push(s); consoleError(...values); };
console.warn = (...values: unknown[]) => { const s = values.map(String).join(' '); warnings.push(s); consoleWarn(...values); };
if (process.env.BIOTA_VULKAN_ICD) {
  const icd = path.resolve(process.env.BIOTA_VULKAN_ICD);
  process.env.VK_ICD_FILENAMES = icd;
  const bytes = await readFile(icd);
  const config = JSON.parse(bytes.toString());
  const library = path.resolve(path.dirname(icd), config.ICD.library_path);
  metadata.nativeIcd = { path: icd, sha256: createHash('sha256').update(bytes).digest('hex'), librarySha256: createHash('sha256').update(await readFile(library)).digest('hex') };
}
Object.assign(globalThis, globals);
const gpu = create(['backend=' + nativeBackend]);
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });

// Three's frame manager is advanced explicitly. This is not a browser animation loop.
const nativeAnimation: { callback: ((time?: number) => void) | null } = { callback: null };
Object.defineProperty(globalThis, 'self', { value: { requestAnimationFrame(callback: (time?: number) => void) { nativeAnimation.callback = callback; return 1; }, cancelAnimationFrame() { nativeAnimation.callback = null; } }, configurable: true });
// r181 Source.getSize has an unconditional instanceof VideoFrame. No video is used here.
Object.defineProperty(globalThis, 'VideoFrame', { value: class UnsupportedVideoFrame {}, configurable: true });
Object.defineProperty(globalThis, 'document', { value: {
  createElement(tag: string) { if (tag !== 'canvas') throw new Error(`Native texture adapter does not implement ${tag}`); return createCanvas(1, 1); },
  createElementNS(_ns: string, tag: string) { if (tag !== 'canvas') throw new Error(`Native texture adapter does not implement ${tag}`); return createCanvas(1, 1); },
}, configurable: true });

const adapter = await gpu.requestAdapter();
let device: GPUDevice | null = null;
let releaseShadowVariants: (() => void) | undefined;
let renderer: import('three/webgpu').WebGPURenderer | null = null;
try {
  if (!adapter) throw new Error('Native WebGPU did not provide an adapter. No render attempted.');
  metadata.adapter = { vendor: adapter.info.vendor, architecture: adapter.info.architecture, device: adapter.info.device, description: adapter.info.description };
  if (classifyAdapter(adapter.info) === 'software') metadata.evidenceClass = 'SOFTWARE_DIAGNOSTIC';
  const requested = ['float32-filterable', 'float32-blendable', 'shader-f16', 'texture-compression-bc', 'texture-compression-etc2', 'texture-compression-astc', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'depth-clip-control'].filter((name) => adapter.features.has(name as GPUFeatureName)) as GPUFeatureName[];
  device = await adapter.requestDevice({ requiredFeatures: requested });
  metadata.features = [...device.features];
  metadata.deviceLimits = Object.fromEntries(Object.getOwnPropertyNames(Object.getPrototypeOf(device.limits)).flatMap((key) => {
    const value = device!.limits[key as keyof GPUSupportedLimits]; return typeof value === 'number' ? [[key, value]] : [];
  }));
  device.addEventListener('uncapturederror', (event) => { errors.push(`WebGPU: ${event.error.message}`); consoleError(event.error.message); });
  const activeDevice = device;
  const T = await import('three');
  const { WebGPURenderer } = await import('three/webgpu');
  let defaultTexture: GPUTexture | null = null;
  const nativeCanvas = { width, height, style: {}, addEventListener() {}, removeEventListener() {} };
  const nativeContext = {
    canvas: nativeCanvas,
    configure(config: GPUCanvasConfiguration) {
      defaultTexture?.destroy();
      defaultTexture = activeDevice.createTexture({ size: { width, height }, format: config.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
    },
    getCurrentTexture() { if (!defaultTexture) throw new Error('Native output target not configured.'); return defaultTexture; },
    unconfigure() { defaultTexture?.destroy(); defaultTexture = null; },
  };
  renderer = new WebGPURenderer({ canvas: nativeCanvas as unknown as HTMLCanvasElement, context: nativeContext as unknown as GPUCanvasContext, device, alpha: false, antialias: true, samples: 4 });
  releaseShadowVariants = separateCutoutShadows(renderer);
  renderer.onDeviceLost = (info) => errors.push(`Device lost: ${info.message}`);
  await renderer.init();
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('Native diagnostic refuses a non-WebGPU backend.');
  renderer.setSize(width, height, false); renderer.setPixelRatio(1);
  renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  if (args.has('trace-copies')) {
    const backend = renderer.backend as typeof renderer.backend & { copyTextureToTexture: (...args: unknown[]) => void; get: (texture: Texture) => { texture?: GPUTexture } };
    const originalCopy = backend.copyTextureToTexture.bind(backend);
    backend.copyTextureToTexture = (...copyArgs: unknown[]) => {
      const source = copyArgs[0] as Texture, destination = copyArgs[1] as Texture;
      console.log('Native copy evidence', JSON.stringify({ source: { name: source.name, image: source.image, nativeClass: backend.get(source).texture?.constructor.name, hasNative: Boolean(backend.get(source).texture) }, destination: { name: destination.name, image: destination.image, nativeClass: backend.get(destination).texture?.constructor.name, hasNative: Boolean(backend.get(destination).texture) }, arguments: copyArgs.slice(2) }));
      originalCopy(...copyArgs);
    };
  }
  const target = new T.RenderTarget(width, height, { type: T.UnsignedByteType, format: T.RGBAFormat, depthBuffer: true });
  target.texture.name = 'native-diagnostic-output';
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(49, width / height, .1, 3000);
  let renderFrame: () => void;
  let updateSystems = (_frameTime: number, _delta: number) => {};
  let systems: WorldSystem[] = [];

  if (smoke) {
    scene.background = new T.Color('#173135');
    const cube = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial({ color: '#e1af65', roughness: .4 }));
    cube.rotation.set(.4, .6, .1); scene.add(cube, new T.HemisphereLight('#c7e6ff', '#49402e', 2));
    const sun = new T.DirectionalLight('#fff0d0', 3); sun.position.set(3, 4, 5); scene.add(sun);
    camera.position.set(2, 1.4, 3); camera.lookAt(0, 0, 0);
    const { PostProcessing } = await import('three/webgpu');
    const { pass } = await import('three/tsl');
    const post = new PostProcessing(renderer); post.outputNode = pass(scene, camera).getTextureNode('output');
    renderFrame = () => post.render();
  } else {
    // Decode the exact committed assets before constructors call the production loader.
    type MaterialMap = { path: string; sha256: string };
    const materialManifest = JSON.parse(await readFile(path.join(repository, 'assets/materials.json'), 'utf8')) as { files: MaterialMap[]; derivatives?: MaterialMap[] }[];
    const decoded = new Map<string, { data: Uint8Array; width: number; height: number }>();
    const packedMaps = JSON.parse(await readFile(path.join(repository, 'assets/surface-response.json'), 'utf8')) as MaterialMap[];
    const yardMaps = JSON.parse(await readFile(path.join(repository, 'assets/service-yard.json'), 'utf8')) as {albedo:MaterialMap;response:MaterialMap;edge:Record<string,MaterialMap>};
    for (const entry of [...packedMaps,yardMaps.response]) {
      const bytes = await readFile(path.join(repository, entry.path));
      if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error('Packed surface checksum mismatch: ' + entry.path);
      // These PNGs store independent measurements in alpha. Drawing through a
      // premultiplied canvas would perturb the normal and roughness channels.
      const { data, width, height } = PNG.sync.read(bytes);
      decoded.set('/' + entry.path.slice(7), { data, width, height });
    }
    for (const entry of [...materialManifest.flatMap(record=>[...record.files,...record.derivatives ?? []]),yardMaps.albedo,...Object.values(yardMaps.edge)]) {
      const bytes = await readFile(path.join(repository, entry.path));
      if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`Texture checksum mismatch: ${entry.path}`);
      const image = await loadImage(bytes); const canvas = createCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      decoded.set('/' + entry.path.replace(/^public\//, ''), { data: new Uint8Array(ctx.getImageData(0, 0, image.width, image.height).data), width: image.width, height: image.height });
    }
    const skies = JSON.parse(await readFile(path.join(repository, 'assets/skies.json'), 'utf8')) as Record<string, {path:string; sha256:string}>;
    for (const entry of Object.values(skies)) {
      const bytes = await readFile(path.join(repository, entry.path));
      if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error('Sky checksum mismatch: ' + entry.path);
      const image = await loadImage(bytes), canvas = createCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      decoded.set('/' + entry.path.slice(7), {data:new Uint8Array(ctx.getImageData(0, 0, image.width, image.height).data), width:image.width, height:image.height});
    }
    const driverDir=path.join(repository,'public/assets/driver');
    const driverManifest=JSON.parse(await readFile(path.join(driverDir,'asset-manifest.json'),'utf8')) as {files:{path:string;sha256:string}[]};
    let driverBytes:ArrayBuffer|undefined;
    for(const entry of driverManifest.files){
      const bytes=await readFile(path.join(driverDir,entry.path));
      if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('Driver checksum mismatch: '+entry.path);
      if(entry.path.endsWith('.glb'))driverBytes=Uint8Array.from(bytes).buffer;
      if(!entry.path.endsWith('.jpg'))continue;
      const img=await loadImage(bytes),canvas=createCanvas(img.width,img.height),ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);decoded.set('/assets/driver/'+entry.path,{data:new Uint8Array(ctx.getImageData(0,0,img.width,img.height).data),width:img.width,height:img.height});
    }
    T.TextureLoader.prototype.load = (function (url: string, onLoad?: (texture: Texture) => void): Texture {
      const pixels = decoded.get(url); if (!pixels) throw new Error(`Native diagnostic has no registered texture: ${url}`);
      const texture = new T.DataTexture(pixels.data, pixels.width, pixels.height, T.RGBAFormat);
      texture.flipY = true; texture.generateMipmaps = true; texture.minFilter = T.LinearMipmapLinearFilter; texture.magFilter = T.LinearFilter; texture.needsUpdate = true;
      queueMicrotask(() => onLoad?.(texture)); return texture;
    }) as unknown as TextureLoader['load'];
    const { layout } = await import('../src/world/layout');
    const { createTerrain } = await import('../src/world/terrain');
    const { createSettlement } = await import('../src/world/settlement');
    const { createPedestrians } = await import('../src/world/pedestrians');
    const { createVehicles } = await import('../src/world/vehicles');
    const { prepareVehicleAsset } = await import('../src/world/vehicle-asset');
    const { createVegetation } = await import('../src/vegetation');
    const { prepareTreeAsset } = await import('../src/vegetation/licensed-tree');
    const { createWater } = await import('../src/water');
    const { createMooredSloop } = await import('../src/water/moored-sloop');
    const { createSeabirds } = await import('../src/atmosphere/seabirds');
    const { RoadsideReflections }=await import('../src/atmosphere/roadside-reflections');
    const { TrafficReflections }=await import('../src/atmosphere/traffic-reflections');
    const { Atmosphere } = await import('../src/atmosphere/environment');
    const { ImagePipeline } = await import('../src/renderer/pipeline');
    const { CAMERA_PRESETS } = await import('../src/tools/presets');
    const { trackBoatCamera, windshieldCamera } = await import('../src/core/camera-rigs');
    const { validateObjectTree, validateAssets, exportSceneManifest } = await import('../src/tools/validation');
    const p = CAMERA_PRESETS.find((candidate) => candidate.id === preset); if (!p) throw new Error(`Unknown preset ${preset}`);
    camera.position.fromArray(p.position); camera.lookAt(new T.Vector3(...p.target)); camera.fov = p.fov; camera.near = p.near; camera.far = p.far; camera.updateProjectionMatrix();
    const prepareCheckedAsset = async <Status extends {state: string; error?: string}>(directory: string, gltfName: string,
      prepare: (options: {gltf: string; basePath: string; loadBuffer: (uri: string) => Promise<ArrayBuffer>; loadTexture: (uri: string) => Promise<Texture>}) => Promise<Status>) => {
      const assetDirectory = path.join(repository, directory);
      const manifest = JSON.parse(await readFile(path.join(assetDirectory, 'asset-manifest.json'), 'utf8')) as {
        id: string; files: {path: string; bytes: number; sha256: string}[];
      };
      const verifiedBytes = new Map<string, Buffer>();
      for (const entry of manifest.files) {
        const bytes = await readFile(path.join(assetDirectory, entry.path));
        if (bytes.byteLength !== entry.bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`${manifest.id}: checksum mismatch for ${entry.path}`);
        verifiedBytes.set(entry.path, bytes);
      }
      const checkedBytes = (uri: string) => {
        const bytes = verifiedBytes.get(uri); if (!bytes) throw new Error(`${manifest.id}: URI lacks a checked manifest entry: ${uri}`); return bytes;
      };
      const status = await prepare({
        gltf: checkedBytes(gltfName).toString('utf8'), basePath: assetDirectory + path.sep,
        loadBuffer: async uri => Uint8Array.from(checkedBytes(uri)).buffer,
        loadTexture: async uri => {
          const image = await loadImage(checkedBytes(uri)), canvas = createCanvas(image.width, image.height);
          const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
          return new T.DataTexture(new Uint8Array(ctx.getImageData(0, 0, image.width, image.height).data), image.width, image.height, T.RGBAFormat);
        },
      });
      if (status.state !== 'ready') throw new Error(`Native diagnostic requires ${manifest.id}: ${status.error ?? status.state}`);
      return {...status, manifest, bytesVerified: true};
    };
    console.log('Preparing licensed vehicle and tree from checked local glTF bytes…');
    const { prepareDriverScan }=await import('../src/world/driver-scan');
    if(!driverBytes)throw Error('Missing driver geometry');await prepareDriverScan(driverBytes);
    metadata.vehicleAsset = await prepareCheckedAsset('public/assets/vehicles/carconcept', 'CarConcept.gltf', prepareVehicleAsset);
    const { prepareVergeAsset } = await import('../src/vegetation/verge-scan');
    await prepareCheckedAsset('public/assets/vegetation/grass_medium_02', 'verge-tufts.gltf', prepareVergeAsset);
    metadata.treeAsset = await prepareCheckedAsset('public/assets/vegetation/island_tree_02', 'island_tree_02_lod2.gltf', prepareTreeAsset);
    console.log('Constructing original scene and source textures…');
    const cityDirectory=path.join(repository,'public/assets/vehicles/city-sample');
    let cityFleet;
    if(existsSync(path.join(cityDirectory,'manifest.json'))){
      const {loadCityFleet}=await import('../src/world/city-fleet');
      const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
      const loader=new GLTFLoader();
      // Node's render harness decodes embedded glTF images through the same native canvas as the other licensed assets.
      loader.register(parser=>({
        name:'NativeCityVehicleImages',
        async loadTexture(index:number){
          const def=parser.json.textures[index],image=parser.json.images[def.source];
          if(image.bufferView===undefined)throw Error('Expected an embedded City Sample Vehicles image');
          const bytes=await parser.getDependency('bufferView',image.bufferView);
          const pixels=await loadImage(Buffer.from(bytes)),canvas=createCanvas(pixels.width,pixels.height);
          const context=canvas.getContext('2d');context.drawImage(pixels,0,0);
          const data=context.getImageData(0,0,pixels.width,pixels.height).data;
          const texture=new T.DataTexture(new Uint8Array(data),pixels.width,pixels.height,T.RGBAFormat);
          const sampler=parser.json.samplers?.[def.sampler]??{};
          const filters:Record<number,typeof T.NearestFilter|typeof T.LinearFilter|typeof T.NearestMipmapNearestFilter|typeof T.LinearMipmapNearestFilter|typeof T.NearestMipmapLinearFilter|typeof T.LinearMipmapLinearFilter>={
            9728:T.NearestFilter,9729:T.LinearFilter,9984:T.NearestMipmapNearestFilter,9985:T.LinearMipmapNearestFilter,9986:T.NearestMipmapLinearFilter,9987:T.LinearMipmapLinearFilter};
          const wrap=(v:number)=>v===33071?T.ClampToEdgeWrapping:v===33648?T.MirroredRepeatWrapping:T.RepeatWrapping;
          texture.minFilter=filters[sampler.minFilter]??T.LinearMipmapLinearFilter;
          texture.magFilter=sampler.magFilter===9728?T.NearestFilter:T.LinearFilter;
          texture.wrapS=wrap(sampler.wrapS);texture.wrapT=wrap(sampler.wrapT);
          texture.generateMipmaps=true;texture.flipY=false;texture.needsUpdate=true;
          parser.associations.set(texture,{textures:index});
          return texture;
        },
      }));
      cityFleet=await loadCityFleet(JSON.parse(await readFile(path.join(cityDirectory,'manifest.json'),'utf8')),
        async file=>Uint8Array.from(await readFile(path.join(cityDirectory,file))).buffer,loader);
    }
    const terrain = createTerrain(layout), settlement = createSettlement(layout), vehicles = createVehicles(layout,cityFleet), vegetation = createVegetation(layout,terrain.group), water = createWater(layout,terrain.gradedTiles);
    terrain.setPlantCover(vegetation.deposits,vegetation.group);
    systems = [terrain, settlement, vehicles, vegetation, water, createSeabirds(layout), createMooredSloop(), createPedestrians(layout)]; systems.forEach((system) => scene.add(system.group));
    if (skyOnly) systems.forEach((system) => { system.group.visible = false; });
    const converted = new Set<Texture>();
    const convertCanvasTexture = (texture: Texture) => {
      if (converted.has(texture) || !(texture as Texture & { isCanvasTexture?: boolean }).isCanvasTexture) return;
      const canvas = texture.image as ReturnType<typeof createCanvas>;
      const bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      texture.image = { data: new Uint8Array(bytes), width: canvas.width, height: canvas.height };
      Object.defineProperty(texture, 'isDataTexture', { value: true }); texture.needsUpdate = true; converted.add(texture);
    };
    scene.traverse((object) => {
      const material = (object as Mesh).material as Material | Material[] | undefined;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) for (const value of Object.values(m)) if (value instanceof T.Texture) convertCanvasTexture(value);
    });
    metadata.convertedCanvasTextures = converted.size;
    await checkpoint('compiling physical sky environment');
    console.log('Compiling physical sky environment…');
    const roadside=skyOnly?undefined:new RoadsideReflections(renderer,[terrain.group,settlement.group,vegetation.group],vehicles.group);
    const {CoastalIrradiance}=await import('../src/atmosphere/irradiance');
    const probeFile=path.join(repository,'public/assets/lighting/coastal-irradiance.bin.gz');
    const probeBytes=skyOnly||!existsSync(probeFile)?undefined:await readFile(probeFile);
    const field=new CoastalIrradiance(probeBytes?gunzipSync(probeBytes):undefined);
    field.bind(scene);
    metadata.diffuseProbeSHA256=probeBytes?createHash('sha256').update(probeBytes).digest('hex'):null;
    const atmosphere = new Atmosphere(scene, renderer, camera, profile,roadside,field);
    // Capture the reflection environment at the same cloud time as the still.
    atmosphere.update(time, 0);
    await atmosphere.setWeather(weather); atmosphere.setWetnessImmediate();
    if (args.has('exposure')) {
      const exposure = Number(args.get('exposure')); if (!Number.isFinite(exposure) || exposure <= 0) throw new Error('--exposure must be positive and finite.');
      renderer.toneMappingExposure = exposure;
    }
    systems.forEach((system) => system.update(atmosphere.state));
    const {reviewCameraPose}=await import('../src/core/review-camera');
    const tourAim=new T.Vector3();
    const vectorOption = (name: string) => {
      const value = args.get(name); if (!value) return null;
      const components = value.split(',').map(Number);
      if (components.length !== 3 || !components.every(Number.isFinite)) throw new Error(`--${name} needs x,y,z`);
      return new T.Vector3(components[0], components[1], components[2]);
    };
    const positionOverride = vectorOption('position'), targetOverride = vectorOption('target');
    const updatePresetCamera = (frameTime: number) => {
      if (preset === 'V7') { const hero=vehicles.getHeroPose(frameTime),pose=windshieldCamera(hero.position,hero.heading);camera.position.copy(pose.position);camera.lookAt(pose.target); }
      if (preset === 'V5') { const pose = vehicles.getCabinPose(frameTime); camera.position.copy(pose.position); camera.lookAt(pose.target); }
      if (preset === 'V0') { const pose = vehicles.getChasePose(frameTime); camera.position.copy(pose.position); camera.lookAt(pose.target); camera.fov = pose.fov; camera.updateProjectionMatrix(); }
      if (preset === 'V3' || preset === 'V4') { const pose = trackBoatCamera(frameTime, p.position, p.target); camera.position.copy(pose.position); camera.lookAt(pose.target); }
      if (preset === 'V6') { reviewCameraPose(frameTime-time,camera.position,tourAim);camera.lookAt(tourAim); }
      if (positionOverride) camera.position.copy(positionOverride);
      if (targetOverride) camera.lookAt(targetOverride);
    };
    updatePresetCamera(time);
    updateSystems = (frameTime, delta) => {
      atmosphere.update(frameTime, delta); systems.forEach((system) => system.update(atmosphere.state)); updatePresetCamera(frameTime);
    };
    metadata.camera = { position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), targetOverride: targetOverride?.toArray() ?? null, fov: camera.fov, near: camera.near, far: camera.far };
    metadata.geometryErrors = validateObjectTree(scene); metadata.assetErrors = validateAssets(systems.flatMap((system) => system.assets));
    metadata.assets = [...systems.flatMap((system) => system.assets),atmosphere.skyAsset];
    const manifest = exportSceneManifest(scene);
    await writeFile(path.join(output, 'scene-manifest.json'), JSON.stringify(manifest));
    metadata.sceneManifest = { file: 'scene-manifest.json', simulationTime: time, state: 'initial scene before captured sequence', objects: manifest.objectCount, instances: manifest.instanceCount, limitations: manifest.limitations };
    metadata.exposure = renderer.toneMappingExposure;
    metadata.renderSettings = {
      shadowMapSize: atmosphere.sun.shadow.mapSize.toArray(), shadowCascades: atmosphere.csm.cascades,
      shadowMaxFar: atmosphere.csm.maxFar,
      shadowType: renderer.shadowMap.type, outputColorSpace: renderer.outputColorSpace,
      toneMapping: renderer.toneMapping, environmentIntensity: scene.environmentIntensity,
      skyRadiance: atmosphere.skyRadiance.value,
      environmentCaptureRequestedTime: time,
      antialiasing: profile.temporalAA ? 'TRAA' : 'FXAA', screenSpaceIndirectLight: profile.screenSpaceIndirectLight,
      bloom: profile.bloom && !args.has('diagnostic'),
    };
    metadata.temporalEvidence = {
      mode: motionStep > 0 ? 'advancing-environment-time-with-preset-camera' : 'fixed-camera-fixed-environment-time',
      temporalAA: profile.temporalAA,
      settleFrames: warmupFrames + (motionStep > 0 ? 0 : frames), simulatedDurationSeconds: Math.max(0, frames - 1) * motionStep,
      historyStart: !profile.temporalAA ? 'not-used-by-profile' : warmupFrames > 0 ? 'fixed-time warm-up before captured sequence' : 'fresh history',
      previousStateUpdatedBeforeEachFrame: true, motionSuitePassed: false, cameraCutResetTested: false,
    };
    const trafficReflections=skyOnly||args.get('roadReflections')==='off'?undefined:
      new TrafficReflections(renderer,scene,settlement.group,vehicles.group,atmosphere,quality==='mobile'?.25:.5,args.get('roadReflections')==='refresh');
    const pipeline = new ImagePipeline(renderer, scene, camera, quality, args.has('diagnostic'), atmosphere.skyProjection.value,field,'on',trafficReflections);
    renderFrame = () => pipeline.render();
  }

  console.log(`Rendering ${smoke ? 'native smoke cube' : preset} ${width} × ${height}, ${quality}, ${frames} frames (native diagnostic)…`);
  renderer.setRenderTarget(target);
  const nativeRenderer = renderer;
  const readOutput = async () => {
    const pixels = await nativeRenderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
    // r181 returns padded GPU rows. Remove row alignment before encoding PNG.
    const stride = Math.ceil(width * 4 / 256) * 256;
    const rgba = new Uint8ClampedArray(width * height * 4);
    const raw = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    for (let y = 0; y < height; y++) rgba.set(raw.subarray(y * stride, y * stride + width * 4), y * width * 4);
    const png = createCanvas(width, height); png.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
    return { rgba, png: await png.encode('png') };
  };
  let lastReadback: FrameReadback<Awaited<ReturnType<typeof readOutput>>> | null = null;
  const frameSequence: Record<string, unknown>[] = [];
  metadata.frameSequence = frameSequence;
  const warmup = {fixedTime: time, requestedFrames: warmupFrames, completedFrames: 0, excludedFromFrameSequence: true};
  metadata.warmup = warmup;
  for (let frame = 0; frame < warmupFrames; frame++) {
    await checkpoint(`warming history at fixed time: frame ${frame + 1} of ${warmupFrames}`);
    nativeAnimation.callback?.(performance.now());
    updateSystems(time, 0);
    device.pushErrorScope('validation');
    renderFrame();
    await device.queue.onSubmittedWorkDone();
    const error = await device.popErrorScope(); if (error) { errors.push(error.message); consoleError(error.message); }
    warmup.completedFrames++;
    console.log(`Native fixed-time warm-up ${frame + 1}/${warmupFrames} complete.`);
  }
  for (let frame = 0; frame < frames; frame++) {
    await checkpoint(`rendering frame ${frame + 1} of ${frames}`);
    nativeAnimation.callback?.(performance.now());
    const frameTime = time + frame * motionStep;
    updateSystems(frameTime, frame === 0 ? 0 : motionStep);
    device.pushErrorScope('validation');
    renderFrame();
    await device.queue.onSubmittedWorkDone();
    const error = await device.popErrorScope(); if (error) { errors.push(error.message); consoleError(error.message); }
    const filename = saveFrames || selectedFrames.has(frame + 1) ? `frame-${String(frame).padStart(4, '0')}.png` : null;
    if (filename) { lastReadback = await readFrame(frame, lastReadback, readOutput); await writeFile(path.join(output, filename), lastReadback.value.png); }
    frameSequence.push({ index: frame, frameNumber: frame + 1, renderedFramesIncludingWarmup: warmup.completedFrames + frame + 1,
      time: frameTime, cameraPosition: camera.position.toArray(), cameraQuaternion: camera.quaternion.toArray(), image: filename });
    await checkpoint(`completed frame ${frame + 1} of ${frames}`);
    console.log(`Native diagnostic frame ${frame + 1}/${frames} complete.`);
  }
  metadata.frameSequence = frameSequence;
  lastReadback = await readFrame(frames - 1, lastReadback, readOutput);
  const { rgba, png } = lastReadback.value;
  const imagePath = path.join(output, `${smoke ? 'smoke' : preset}-${weather}-${quality}.png`);
  await writeFile(imagePath, png);
  const rgb = rgba.filter((_value, i) => i % 4 !== 3);
  let lo = 255, hi = 0, sum = 0; for (const value of rgb) { lo = Math.min(lo, value); hi = Math.max(hi, value); sum += value; }
  metadata.pixelRange = { min: lo, max: hi, mean: sum / rgb.length };
  metadata.renderInfo = {
    drawCalls: renderer.info.render.drawCalls, renderPassCalls: renderer.info.render.frameCalls,
    totalRenderCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    scope: 'Last captured frame; totalRenderCalls alone counts lifetime render invocations, not draw calls.',
  };
  metadata.image = imagePath; metadata.imageFrameNumber = frames; metadata.imageRenderedFrameCount = warmup.completedFrames + frames;
  metadata.status = errors.length ? 'RENDERED_WITH_ERRORS' : 'RENDERED';
  metadata.stage = 'complete';
  console.log(`Saved ${imagePath}`);
} catch (error) {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  errors.push(message); metadata.status = 'FAILED'; metadata.stage = 'failed'; consoleError(message); process.exitCode = 1;
} finally {
  releaseShadowVariants?.();
  const initialHashes = { ...sourceHashes };
  let sourceAuditComplete = true;
  try { await captureSourceHashes(); }
  catch (error) { sourceAuditComplete = false; metadata.sourceAuditError = String(error); }
  metadata.sourceHashesAtEnd = { ...sourceHashes };
  const changedSource = [...new Set([...Object.keys(initialHashes), ...Object.keys(sourceHashes)])].filter((filename) => initialHashes[filename] !== sourceHashes[filename]);
  metadata.sourceChangedDuringRun = changedSource;
  metadata.sourceHashes = initialHashes;
  let commitAtEnd: string | null = null, sourceDirtyAtEnd: boolean | null = null;
  try {
    commitAtEnd = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
    sourceDirtyAtEnd = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: repository, encoding: 'utf8' }).trim());
  } catch { /* Keep unavailable end provenance explicit. */ }
  metadata.commitAtEnd = commitAtEnd; metadata.sourceDirtyAtEnd = sourceDirtyAtEnd;
  metadata.sourceAuditComplete = sourceAuditComplete;
  metadata.cleanSourceCommitEvidence = sourceAuditComplete && sourceDirty === false && sourceDirtyAtEnd === false && commitAtEnd === commit && changedSource.length === 0;
  metadata.elapsedWallSeconds = (Date.now() - started) / 1000;
  metadata.elapsedMeaning = 'Offline native diagnostic wall time only; not real-time FPS, browser performance or target hardware speed.';
  await writeFile(path.join(output, 'diagnostics.json'), JSON.stringify(metadata, null, 2));
  try { renderer?.dispose(); } catch {}
  device?.destroy();
  Reflect.deleteProperty(globalThis.navigator, 'gpu');
  process.exit(process.exitCode ?? (errors.length ? 1 : 0));
}
