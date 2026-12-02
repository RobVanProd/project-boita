import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Quaternion, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetRecord } from '../core/types';
import { certifyVehicleMaps } from '../renderer/vehicle-map-coverage';
import { createCityLampState, hasCityLampMask, prepareCityLampGeometry } from './city-lamps';

type Triple = [number, number, number];
interface Wheel {
  name: string;
  front: boolean;
  center: Triple;
  radius: number;
  spinAxis: Triple;
  steerAxis: Triple;
}
interface Model {
  id: string;
  file: string;
  sourceAsset: string;
  sha256: string;
  wheelbase: number;
  paintMaterials?: string[];
  fixedLivery?: boolean;
  dimensions: Triple;
  wheels: Wheel[];
}
export interface CityFleetManifest { version: number; vehicles: Model[] }
export const CITY_FLEET_ROOT = '/assets/vehicles/city-sample/';

interface PreparedModel { model: Model; scene: Group; hasRunningMask?: boolean }

/** Project registrations onto the two original plate surfaces in vehicle-local metres. */
function applyRegistration(group: Group, texture: Texture) {
  group.updateMatrixWorld(true);
  group.traverse(object => {
    if (!(object instanceof Mesh) || Array.isArray(object.material) || !/licenseplate/i.test(object.material.name)) return;
    const geometry = object.geometry.clone();
    const positions = geometry.getAttribute('position');
    const points = Array.from({length: positions.count}, (_, i) => new Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld));
    const uvs = new Float32Array(points.length * 2);
    for (const end of [-1, 1]) {
      const face = points.filter(p => p.z * end > 0);
      if (!face.length) continue;
      const xs = face.map(p => p.x), ys = face.map(p => p.y);
      const left = Math.min(...xs), bottom = Math.min(...ys);
      const width = Math.max(...xs) - left, height = Math.max(...ys) - bottom;
      if (width <= 0 || height <= 0) continue;
      points.forEach((p,i) => {
        if (p.z * end <= 0) return;
        const horizontal = (p.x - left) / width;
        uvs[i*2] = end > 0 ? horizontal : 1 - horizontal;
        uvs[i*2+1] = (p.y - bottom) / height;
      });
    }
    geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
    object.geometry = geometry;
    object.material = new MeshStandardMaterial({name:'Coastal registration', map:texture, roughness:.54, metalness:.12});
  });
}

/** Some source paint and trim vertices have an empty authored tangent. A zero
 * tangent or bitangent cannot be normalized during tangent-space normal mapping. */
export function repairCityTangents(geometry:BufferGeometry) {
  const normal=geometry.getAttribute('normal'), tangent=geometry.getAttribute('tangent');
  if(!normal||!tangent)return;
  const n=new Vector3(),t=new Vector3(),cross=new Vector3(),missing:number[]=[];
  for(let i=0;i<tangent.count;i++){
    n.fromBufferAttribute(normal,i);t.fromBufferAttribute(tangent,i);
    if(!(cross.crossVectors(n,t).lengthSq()>.000001)||Math.abs(tangent.getW(i))<.5)missing.push(i);
  }
  if(!missing.length)return;
  const uv=geometry.getAttribute('uv'),derived=new BufferGeometry();
  if(geometry.index&&uv){
    derived.setIndex(geometry.index);
    derived.setAttribute('uv',uv);derived.setAttribute('position',geometry.getAttribute('position'));
    derived.setAttribute('normal',normal);derived.computeTangents();
  }
  const candidates=derived.getAttribute('tangent');
  // Keep the source accessor intact when it is shared by more than one primitive.
  const fixed=tangent.clone();
  for(const i of missing){
    n.fromBufferAttribute(normal,i);
    if(candidates)t.fromBufferAttribute(candidates,i);else t.set(0,0,0);
    let handedness=candidates?.getW(i)??1;
    if(!(cross.crossVectors(n,t).lengthSq()>.000001)){
      // No UV derivative exists on a collapsed source chart. Use a unit axis
      // orthogonal to this normal; the original normal and UV are unchanged.
      t.set(Math.abs(n.z)<.9?0:1,0,Math.abs(n.z)<.9?1:0).cross(n).normalize();
      handedness=tangent.getW(i)<0?-1:1;
    }
    fixed.setXYZW(i,t.x,t.y,t.z,handedness<0?-1:1);
  }
  geometry.setAttribute('tangent',fixed);
}

/** Models are prepared once; cloned skeletons give each moving vehicle independent wheel poses. */
export async function loadCityFleet(
  manifest: CityFleetManifest,
  read: (name: string) => Promise<ArrayBuffer>,
  loader = new GLTFLoader(),
  closePickup?: ReadonlyMap<string,BufferGeometry>,
) {
  if (manifest.version !== 1 || !manifest.vehicles.length) throw Error('Invalid City Sample Vehicles manifest');
  const models = await Promise.all(manifest.vehicles.map(async model => {
    if (!/^[\w.-]+\.glb$/i.test(model.file) || !model.sourceAsset || !model.dimensions.every(n => n > 0 && Number.isFinite(n))) {
      throw Error('Invalid City Sample Vehicles export ' + model.id);
    }
    const bytes = await read(model.file);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
    if (hex !== model.sha256.toLowerCase()) throw Error('City Sample Vehicles checksum failed for ' + model.file);
    const {scene, parser} = await loader.parseAsync(bytes, '');
    const hasRunningMask=prepareCityLampGeometry(scene);
    await certifyVehicleMaps(scene, parser);
    scene.traverse(object => {
      if (object instanceof Mesh) {
        repairCityTangents(object.geometry);
        object.castShadow = true;
        object.receiveShadow = true;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (model.paintMaterials?.includes(material.name)) material.userData.cityVehiclePaint = true;
        }
      }
    });
    if (!(model.wheelbase > 0) || model.wheels.length < 4 || new Set(model.wheels.map(w => w.name)).size !== model.wheels.length) {
      throw Error('Incomplete running gear on ' + model.id);
    }
    for (const wheel of model.wheels) {
      const validAxis = (axis: Triple) => Array.isArray(axis) && axis.length === 3 &&
        axis.every(Number.isFinite) && Math.abs(Math.hypot(...axis) - 1) < .01;
      if (!scene.getObjectByName(wheel.name) || !(wheel.radius > 0) || !validAxis(wheel.spinAxis) || !validAxis(wheel.steerAxis)) {
        throw Error('Incomplete wheel binding on ' + model.id + ' / ' + wheel.name);
      }
    }
    return {model, scene, hasRunningMask};
  }));
  return new CityFleet(models,closePickup);
}

export class CityFleet {
  private readonly counts = new Map<string, number>();

  private readonly detailInstances: { group: Group; close: boolean; parts: {mesh:Mesh; far:BufferGeometry; near:BufferGeometry}[] }[] = [];
  private readonly detailPosition = new Vector3();
  constructor(private readonly models: PreparedModel[], private readonly closePickup?: ReadonlyMap<string,BufferGeometry>) {}

  /** The reflection index must be ready for both sides of the first ordinary LOD switch. */
  detailGeometry() {
    return new Set(this.detailInstances.flatMap(item=>item.parts.flatMap(p=>[p.far,p.near])));
  }

  updateDetail(eye:Vector3) {
    for(const item of this.detailInstances) {
      const distanceSq=item.group.getWorldPosition(this.detailPosition).distanceToSquared(eye);
      // Hysteresis prevents a slowly moving car from switching every frame near the cut.
      const close=distanceSq < (item.close ? 36*36 : 29*29);
      if(close===item.close)continue;
      for(const part of item.parts)part.mesh.geometry=close ? part.near : part.far;
      item.close=close;
    }
  }

  /** Read the geometry actually selected by the ordinary distance switch. */
  inspectDetail() {
    return this.detailInstances.map(({group,parts}) => ({
      slot: group.userData.fleetSlot as number,
      model: group.userData.cityVehicleId as string,
      panels: parts.map(({mesh,near}) => ({
        mesh: mesh.name,
        variant: mesh.geometry===near ? 'close' : 'standard',
        triangles: (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count)/3,
      })),
    }));
  }

  /** Vehicle identity and registration slot stay independent when new fleet models arrive. */
  instantiate(slot: number, registration?: Texture, modelId?:string) {
    const {model, scene, hasRunningMask} = this.models.find(prepared=>prepared.model.id===modelId) ?? this.models[slot % this.models.length];
    const group = new Group();
    group.name = 'City Sample Vehicles · ' + model.id;
    group.userData.sourceAsset = model.sourceAsset;
    group.userData.cityVehicleId = model.id;
    group.userData.fleetSlot = slot;
    group.add(clone(scene));
    if(model.id==='city-04' && this.closePickup) {
      const parts:{mesh:Mesh;far:BufferGeometry;near:BufferGeometry}[]=[];
      group.traverse(object=>{
        if(!(object instanceof Mesh)||Array.isArray(object.material))return;
        const near=this.closePickup!.get(object.material.name);
        if(near)parts.push({mesh:object,far:object.geometry,near});
      });
      if(parts.length!==this.closePickup.size)throw Error('Near pickup panels do not match the fleet model');
      this.detailInstances.push({group,close:false,parts});
    }
    if (registration) applyRegistration(group, registration);
    this.counts.set(model.id, (this.counts.get(model.id) ?? 0) + 1);
    // Vehicle instances share geometry and textures. Their rear lamp lenses need
    // independent emission because each car brakes at a different point on the route.
    const tailLamps = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    const localPaint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    // The pack's vehicle Blueprints vary a shared paint parameter. Keep the lead
    // car's authored finish and vary the other cars without tinting glass or chrome.
    const finishes = [0xb68d4e, 0x42667e, 0x954532, 0xbab6a4, 0x668278, 0x555b62, 0xa58d73, null, 0x9faeaa, 0xcbbaa7];
    const finish = model.fixedLivery ? null : finishes[slot % finishes.length];
    const lights=createCityLampState();
    function instanceMaterial(material: MeshStandardMaterial) {
      if (!(material instanceof MeshStandardMaterial)) return material;
      if (hasCityLampMask(material)) return lights.material(material);
      if (finish !== null && material.userData.cityVehiclePaint) {
        let paint = localPaint.get(material);
        if (!paint) {
          paint = material.clone();
          paint.color.setHex(finish);
          localPaint.set(material, paint);
        }
        return paint;
      }
      if (hasRunningMask || !/glass.*red|tail.*light|brake.*light/i.test(material.name)) return material;
      let local = tailLamps.get(material);
      if (!local) {
        local = material.clone();
        local.emissive.setHex(0xd71908);
        local.emissiveIntensity = .09;
        tailLamps.set(material, local);
      }
      return local;
    }
    group.traverse(object => {
      if (object instanceof Mesh) object.material = Array.isArray(object.material) ? object.material.map(instanceMaterial) : instanceMaterial(object.material);
    });
    const wheels = model.wheels.map(w => {
      const object = group.getObjectByName(w.name)!;
      return {wheel: w, object, rest: object.quaternion.clone(),
        spin: new Vector3(...w.spinAxis).normalize(), steer: new Vector3(...w.steerAxis).normalize()};
    });
    const rotation = new Quaternion();
    return {
      group,
      wheels: [] as Group[],
      steering: null,
      wheelbase: model.wheelbase,
      dimensions: model.dimensions,
      beamMount: [0, model.dimensions[1] * .44, model.dimensions[2] * .46] as Triple,
      setBrakeIntensity(value: number, running = 0, headlamps = false) {
        lights.update(headlamps,running,Math.max(0,value-running));
        for (const lamp of tailLamps.values()) lamp.emissiveIntensity = value;
      },
      advanceWheels(distance: number, curvature: number) {
        for (const {wheel,object,rest,spin,steer} of wheels) {
          const yaw = wheel.front ? Math.atan2(model.wheelbase * curvature, 1 - wheel.center[0] * curvature) : 0;
          object.quaternion.copy(rest).multiply(rotation.setFromAxisAngle(steer, yaw))
            .multiply(rotation.setFromAxisAngle(spin, distance / wheel.radius));
        }
      },
    };
  }

  get assetRecords(): AssetRecord[] {
    return this.models.filter(({model}) => this.counts.has(model.id)).map(({model}) => ({
      id: 'city-sample-' + model.id, kind: 'vehicle', source: 'Epic Games / City Sample Vehicles / ' + model.sourceAsset,
      license: 'Fab Standard License', version: model.sha256, seed: 0,
      dimensions: model.dimensions, count: this.counts.get(model.id)!,
    }));
  }
}

async function loadClosePickup(get:(file:string)=>Promise<Response>) {
  const bytes=await (await get('city-04-close.glb')).arrayBuffer();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!=='4bf01034173da6927263f08c7f083f4dce7c9da754f8cbc518aeb929643bfc0a')throw Error('Near pickup geometry checksum mismatch');
  const {scene}=await new GLTFLoader().parseAsync(bytes,'');
  const panels=new Map<string,BufferGeometry>();
  scene.traverse(mesh=>{
    if(mesh instanceof Mesh){
      repairCityTangents(mesh.geometry);
      panels.set(mesh.name,mesh.geometry);
    }
  });
  return panels;
}

export async function loadBrowserCityFleet(includeClosePickup=false) {
  async function get(file: string) {
    const response = await fetch(CITY_FLEET_ROOT + file);
    if (!response.ok) throw Error('City Sample Vehicles could not load ' + file + ' (' + response.status + ')');
    return response;
  }
  const manifest: CityFleetManifest = await (await get('manifest.json')).json();
  const detail=includeClosePickup ? await loadClosePickup(get) : undefined;
  return loadCityFleet(manifest, async file => (await get(file)).arrayBuffer(),new GLTFLoader(),detail);
}
