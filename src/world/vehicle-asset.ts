import {
  Box3, ClampToEdgeWrapping, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter,
  LinearMipmapNearestFilter, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  MirroredRepeatWrapping, NearestFilter, NearestMipmapLinearFilter, NearestMipmapNearestFilter,
  Quaternion, RepeatWrapping, Texture, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { shareCarConceptOcclusion } from './carconcept-occlusion';
import { assertRequiredGLTFTextures } from './gltf-validation';

/** Native diagnostics inject byte IO only; browser and native use the same parser, meshes and materials. */
export interface VehicleAssetOptions {
  gltf?: string;
  basePath?: string;
  /** Receives a relative URI declared by the checked-in glTF, never a prefixed path. */
  loadBuffer?: (uri: string) => Promise<ArrayBuffer>;
  /** Return decoded, untransformed pixels. This module applies sampling and glTF channel color space. */
  loadTexture?: (uri: string) => Promise<Texture>;
}
export interface VehicleAssetStatus {
  state: 'unprepared' | 'ready' | 'failed';
  error?: string;
  dimensions?: [number, number, number];
  triangles?: number;
  meshes?: number;
}
export interface ImportedWheel {
  steering: Group;
  rolling: Group;
  front: boolean;
  radius: number;
}
export interface ImportedVehicle {
  group: Group;
  wheels: ImportedWheel[];
  steering: Group;
  steeringRest: Quaternion;
  brake: MeshStandardMaterial;
  wheelbase: number;
  dimensions: [number, number, number];
}

const DEFAULT_PATH = '/assets/vehicles/carconcept/';
const wheelNames = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];
let status: VehicleAssetStatus = { state: 'unprepared' };
let prepared: ImportedVehicle | null = null;
let preparing: Promise<VehicleAssetStatus> | null = null;

export function vehicleAssetStatus(): VehicleAssetStatus { return { ...status }; }

/** Load and validate once before the synchronous world constructors. Load failures stay explicit. */
export async function prepareVehicleAsset(options: VehicleAssetOptions = {}): Promise<VehicleAssetStatus> {
  if (preparing) return preparing;
  if (prepared) return vehicleAssetStatus();
  preparing = (async () => {
    try {
      const basePath = options.basePath ?? DEFAULT_PATH;
      const source = options.gltf ?? await fetch(basePath + 'CarConcept.gltf').then(r => {
        if (!r.ok) throw new Error(`CarConcept HTTP ${r.status}`);
        return r.text();
      });
      if (typeof source !== 'string' || !source.length) throw new Error('CarConcept source was empty.');
      const manifest = JSON.parse(source);
      // Fail closed if an unsanitized upstream file is accidentally substituted.
      if (manifest.images?.some((image: { uri?: string }) => /Khronos_C|Tireside_[CN]/.test(image.uri ?? ''))) {
        throw new Error('Refusing trademark-bearing CarConcept maps; use the checked-in derived asset.');
      }
      const loader = new GLTFLoader();
      if (options.loadBuffer || options.loadTexture) {
        loader.register(parser => {
          const buffers = new Map<number, Promise<ArrayBuffer>>();
          return {
            name: 'BIOTA_native_asset_io',
            ...(options.loadBuffer ? {
              loadBufferView(index: number) {
                const view = parser.json.bufferViews[index];
                let buffer = buffers.get(view.buffer);
                if (!buffer) {
                  buffer = options.loadBuffer!(parser.json.buffers[view.buffer].uri);
                  buffers.set(view.buffer, buffer);
                }
                return buffer.then(bytes => bytes.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
              },
            } : {}),
            ...(options.loadTexture ? {
              async loadTexture(index: number) {
                const definition = parser.json.textures[index];
                const uri = parser.json.images[definition.source].uri;
                const texture = await options.loadTexture!(uri);
                texture.name = uri;
                texture.flipY = false;
                const sampler = parser.json.samplers?.[definition.sampler] ?? {};
                const wraps = { 33071: ClampToEdgeWrapping, 33648: MirroredRepeatWrapping, 10497: RepeatWrapping };
                const filters = { 9728: NearestFilter, 9729: LinearFilter, 9984: NearestMipmapNearestFilter, 9985: LinearMipmapNearestFilter, 9986: NearestMipmapLinearFilter, 9987: LinearMipmapLinearFilter };
                texture.wrapS = wraps[sampler.wrapS as keyof typeof wraps] ?? RepeatWrapping;
                texture.wrapT = wraps[sampler.wrapT as keyof typeof wraps] ?? RepeatWrapping;
                texture.magFilter = sampler.magFilter === 9728 ? NearestFilter : LinearFilter;
                texture.minFilter = filters[sampler.minFilter as keyof typeof filters] ?? LinearMipmapLinearFilter;
                texture.generateMipmaps = true;
                texture.anisotropy = 4;
                texture.needsUpdate = true;
                parser.associations.set(texture, { textures: index });
                return texture;
              },
            } : {}),
          };
        });
      }
      const gltf = await loader.parseAsync(source, basePath);
      await assertRequiredGLTFTextures(gltf, 'Car Concept');
      shareCarConceptOcclusion(gltf.scenes);
      prepared = normalizeVehicle(gltf.scene);
      let meshes = 0, triangles = 0;
      prepared.group.traverse(object => {
        if (object instanceof Mesh) { meshes++; triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3; }
      });
      status = { state: 'ready', dimensions: prepared.dimensions, meshes, triangles };
    } catch (error) {
      status = { state: 'failed', error: error instanceof Error ? error.message : String(error) };
      console.error(`[BIOTA] Licensed hero vehicle failed to load: ${status.error}. The original sedan fallback will be visible.`);
    }
    return vehicleAssetStatus();
  })();
  return preparing;
}

// normalizeVehicle bakes every primitive into its pivot's local space. Keep that pivot,
// imported UV channels, tangents and material, then submit its solid panels together.
function batchOpaquePanels(pivot:Group) {
  const buckets=new Map<string,Mesh[]>();
  for(const part of pivot.children){
    if(part instanceof Group){batchOpaquePanels(part);continue;}
    if(!(part instanceof Mesh)||Array.isArray(part.material)||part.material.transparent)continue;
    const g=part.geometry;
    const attributes=Object.keys(g.attributes).sort().map(k=>{
      const a=g.getAttribute(k);return [k,a.array.constructor.name,a.itemSize,a.normalized].join('-');
    }).join('/');
    const key=part.material.uuid+'|'+Boolean(g.index)+'|'+attributes;
    const bucket=buckets.get(key)??[];bucket.push(part);buckets.set(key,bucket);
  }
  for(const parts of buckets.values()){
    if(parts.length<2)continue;
    const geometry=mergeGeometries(parts.map(part=>part.geometry));
    if(!geometry)throw Error('Could not merge compatible vehicle panels');
    const mesh=new Mesh(geometry,parts[0].material);
    mesh.name='rigid-'+parts[0].name;mesh.castShadow=mesh.receiveShadow=true;
    mesh.userData.assetId='carconcept-ccby40';mesh.userData.sourcePanels=parts.map(p=>p.name);
    pivot.remove(...parts);pivot.add(mesh);parts.forEach(part=>part.geometry.dispose());
  }
}

function normalizeVehicle(scene: Group): ImportedVehicle {
  scene.updateMatrixWorld(true);
  const sourceWheels = wheelNames.map(name => {
    const wheel = scene.getObjectByName(name);
    if (!wheel) throw new Error(`CarConcept is missing ${name}.`);
    return wheel;
  });
  // Upstream is a posed product shot: both front wheels are steered thirty degrees.
  // Counter that display pose before creating independent steering and rolling axes.
  for (const wheel of sourceWheels.slice(0, 2)) {
    const axis = new Vector3().setFromMatrixColumn(wheel.matrixWorld, 0).normalize();
    const pivot = new Group(); pivot.position.copy(wheel.getWorldPosition(new Vector3())); scene.add(pivot);
    pivot.attach(wheel); pivot.rotation.y = Math.atan2(axis.z, axis.x);
  }
  scene.updateMatrixWorld(true);
  const initial = new Box3().setFromObject(scene, true), scale = 4.8 / initial.getSize(new Vector3()).z;
  const centres = sourceWheels.map(wheel => wheel.getWorldPosition(new Vector3()));
  const axleCentre = centres.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(.25);
  const transform = new Matrix4().makeScale(scale, scale, scale).multiply(new Matrix4().makeTranslation(-axleCentre.x, -initial.min.y, -axleCentre.z));
  const group = new Group(); group.name = 'CarConcept-unbranded-licensed-hero'; group.userData.assetId = 'carconcept-ccby40';
  const wheels = centres.map((centre, index) => {
    const steering = new Group(); steering.name = `wheel-steer-${wheelNames[index]}`;
    steering.position.copy(centre).applyMatrix4(transform); group.add(steering);
    const rolling = new Group(); rolling.name = `wheel-roll-${wheelNames[index]}`; steering.add(rolling);
    return { steering, rolling, front: index < 2, radius: steering.position.y };
  });
  const steeringSource = scene.getObjectByName('InteriorSteeringCylinder');
  const steeringCentreSource = scene.getObjectByName('InteriorSteeringWheel01');
  if (!steeringSource || !steeringCentreSource) throw new Error('CarConcept cabin steering geometry is incomplete.');
  const steering = new Group(); steering.name = 'licensed-cabin-steering';
  steering.position.copy(steeringCentreSource.getWorldPosition(new Vector3())).applyMatrix4(transform);
  const steeringAxis = new Vector3().setFromMatrixColumn(steeringSource.matrixWorld, 1).normalize();
  steering.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), steeringAxis);
  const steeringRest = steering.quaternion.clone(); group.add(steering); group.updateMatrixWorld(true);
  const wheelTransforms = wheels.map(wheel => new Matrix4().makeTranslation(-wheel.steering.position.x, -wheel.steering.position.y, -wheel.steering.position.z));
  const steeringInverse = steering.matrixWorld.clone().invert();
  let brake: MeshStandardMaterial | null = null;
  const materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const convertMaterial = (original: MeshStandardMaterial) => {
      const cached = materials.get(original); if (cached) return cached;
      const material = original.clone(); material.name = `carconcept-${original.name || 'panel'}`;
      material.envMapIntensity = 1;
      if (material instanceof MeshPhysicalMaterial) {
        // Transparent closed glazing remains readable from the cabin without a second scene transmission pass.
        if (original.name === 'Glass') { material.transmission = 0; material.transparent = true; material.opacity = .085; material.forceSinglePass = true; material.roughness = .055; material.metalness = 0; material.color.set(0x667b78); material.side = DoubleSide; material.depthWrite = false; }
        if (original.name.startsWith('Paint')) { material.clearcoatRoughness = .14; material.normalScale.multiplyScalar(.35); }
      }
      if (original.name === 'Headlight') material.emissiveIntensity = .35;
      if (original.name === 'Dashboard') material.emissiveIntensity = .65;
      if (original.name === 'Signallight') material.emissiveIntensity = .12;
      if (original.name === 'Brakelight') { material.emissiveIntensity = .18; brake = material; }
      // A roughness floor avoids perfectly specular undersampled mirrors and rims in wide shots.
      if (original.name === 'Mirror') material.roughness = .065;
      if (original.name === 'Rim2') material.roughness = .12;
      materials.set(original, material); return material;
    };
    const geometry = object.geometry.clone(); geometry.applyMatrix4(transform.clone().multiply(object.matrixWorld));
    let material = Array.isArray(object.material) ? object.material.map(convertMaterial) : convertMaterial(object.material);
    if (object.name === 'BodyWindshield' && material instanceof MeshPhysicalMaterial) {
      // The raked front pane needs its own view-dependent reflectance. The other
      // glass panels share the source material and keep their cabin visibility.
      material = material.clone();
      material.userData.laminatedWindshield = true;
    }
    const mesh = new Mesh(geometry, material); mesh.name = object.name; mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.assetId = 'carconcept-ccby40';
    let ancestor = object.parent, wheelIndex = -1, steeringPart = object === steeringSource;
    while (ancestor && ancestor !== scene) {
      const index = sourceWheels.indexOf(ancestor); if (index >= 0) wheelIndex = index;
      if (ancestor === steeringSource) steeringPart = true;
      ancestor = ancestor.parent;
    }
    if (wheelIndex >= 0) {
      geometry.applyMatrix4(wheelTransforms[wheelIndex]);
      // Calipers steer with the hub but remain stationary while the disc, rim and tire turn.
      (object.name.includes('BrakePad') ? wheels[wheelIndex].steering : wheels[wheelIndex].rolling).add(mesh);
    } else if (steeringPart) {
      geometry.applyMatrix4(steeringInverse); steering.add(mesh);
    } else group.add(mesh);
  });
  if (!brake) throw new Error('CarConcept brake light material is missing.');
  batchOpaquePanels(group);
  group.updateMatrixWorld(true);
  const size = new Box3().setFromObject(group, true).getSize(new Vector3());
  const dimensions: [number, number, number] = [size.x, size.y, size.z];
  const wheelbase = Math.abs(wheels[0].steering.position.z - wheels[2].steering.position.z);
  return { group, wheels, steering, steeringRest, brake, wheelbase, dimensions };
}

export function instantiateVehicleAsset(): ImportedVehicle | null {
  if (status.state === 'unprepared') throw new Error('Call and await prepareVehicleAsset() before createVehicles().');
  if (!prepared) return null;
  const group = prepared.group.clone(true), materialClones = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  let brake: MeshStandardMaterial | null = null;
  group.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const clone = (source: MeshStandardMaterial) => {
      let material = materialClones.get(source);
      if (!material) { material = source.clone(); materialClones.set(source, material); }
      if (source === prepared!.brake) brake = material;
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(clone) : clone(object.material);
  });
  const wheels = prepared.wheels.map(wheel => ({
    steering: group.getObjectByName(wheel.steering.name) as Group,
    rolling: group.getObjectByName(wheel.rolling.name) as Group,
    front: wheel.front, radius: wheel.radius,
  }));
  return { group, wheels, steering: group.getObjectByName(prepared.steering.name) as Group, steeringRest: prepared.steeringRest.clone(), brake: brake!, wheelbase: prepared.wheelbase, dimensions: [...prepared.dimensions] };
}
