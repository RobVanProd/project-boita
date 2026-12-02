import { Box3, Group, Mesh, Scene, Vector3, type Material } from 'three';
import { MeshStandardNodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { repairCityTangents } from '../../src/world/city-fleet';

const applied = new WeakMap<Scene, { id: string; restore: () => void }>();
const station = new Vector3(-34.1, 2.7, -23);

function originalStationPickup(scene:Scene) {
  const traffic=scene.getObjectByName('Coastal traffic and parked vehicles');
  const matches=traffic?.children.filter(car=>
    (car.userData.cityVehicleId==='city-04'||car.userData.assetId==='coastal-work-pickup') &&
    car.getWorldPosition(new Vector3()).distanceTo(station)<4);
  if(matches?.length!==1 || !(matches[0] instanceof Group))throw Error('Expected one frozen work pickup at the lab station.');
  return matches[0];
}

export async function availableLabVehicles(scene:Scene) {
  const city=originalStationPickup(scene).userData.cityVehicleId==='city-04';
  const response=await fetch('/assets/lab-vehicles/manifest.json');
  const assets=response.ok ? await response.json().catch(()=>({})) : {};
  const variants=city?['city-close','pickup','sedan']:['pickup','sedan'];
  return {city,ids:['original',...variants.filter(id=>assets[id]?.file===id+'.glb' && /^[a-f0-9]{64}$/.test(assets[id].sha256))]};
}


/** Call after freezing vehicle poses and before clipping the ten-metre scene.
 * The two measured, axle-centred glTFs live beside their private SHA-256 manifest. */
export async function selectLabVehicle(scene: Scene, renderer: WebGPURenderer, selection: string | null, reflections?: {trackVehicle:(root:Group)=>()=>void}) {
  const id = selection || 'original';
  const existing = applied.get(scene);
  if (existing?.id === id) return;
  if (id === 'original') {
    if (existing) {
      existing.restore();
      applied.delete(scene);
    }
    return;
  }
  if (!['pickup', 'sedan', 'city-close'].includes(id)) throw Error('Unknown private lab vehicle ' + id);
  scene.updateMatrixWorld(true);
  const original=originalStationPickup(scene);
  const city=original.userData.cityVehicleId==='city-04';
  if(id==='city-close' && !city)throw Error('The close-detail shell needs the installed standard City Sample pickup.');
  let environment: Node | null = null;
  original.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof MeshStandardNodeMaterial && material.envNode && material.userData.cityVehiclePaint) {
        environment = material.envNode;
      }
    }
  });
  if (city && !environment) throw Error('Missing local reflection field on the reference pickup.');

  const base = '/assets/lab-vehicles/';
  const manifestResponse = await fetch(base + 'manifest.json');
  if (!manifestResponse.ok) throw Error('Private vehicle study manifest is unavailable.');
  const manifest = await manifestResponse.json() as Record<string, { file: string; sha256: string; dimensions: number[] }>;
  const entry = manifest[id];
  if (!entry || entry.file !== id + '.glb' || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw Error('Invalid asset record for ' + id);
  const response = await fetch(base + entry.file);
  if (!response.ok) throw Error('Private vehicle study asset is unavailable: ' + id);
  const bytes = await response.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), v => v.toString(16).padStart(2, '0')).join('');
  if (hash !== entry.sha256) throw Error('Vehicle study checksum mismatch for ' + id);
  const { scene: model } = await new GLTFLoader().parseAsync(bytes, '');
  if (id === 'city-close') {
    const replacements = [
      ['MI_vehTruck_vehicle04_1_m_veh_carpaint', 4778, 101060],
      ['MI_vehTruck_vehicle04_2_m_veh_metal_chrome', 262, 8616],
    ] as const;
    const find = (root: Group, material: string, triangles: number) => {
      const result: Mesh[] = [];
      root.traverse(o => {
        if (!(o instanceof Mesh) || Array.isArray(o.material) || o.material.name !== material) return;
        const n = o.geometry.index?.count ?? o.geometry.getAttribute('position').count;
        if (n === triangles * 3) result.push(o);
      });
      if (result.length !== 1) throw Error('Missing unique pickup body section ' + material);
      return result[0];
    };
    const parts = replacements.map(([name, low, high]) => {
      const originalPart = find(original, name, low);
      const detail = find(model, name, high).geometry;
      repairCityTangents(detail);
      return { originalPart, detail, prior: originalPart.geometry };
    });
    // The two sections share the very same source coordinate system and UV atlas.
    // Keep the actual instance's paint parameters, reflected environment and pose.
    existing?.restore();
    for (const { originalPart, detail } of parts) originalPart.geometry = detail;
    applied.set(scene, { id, restore: () => {
      for (const { originalPart, prior } of parts) originalPart.geometry = prior;
    } });
    return;
  }
  const dims = new Box3().setFromObject(model, true).getSize(new Vector3()).toArray();
  if (dims.some((v, i) => !Number.isFinite(v) || Math.abs(v - entry.dimensions[i]) > .015)) {
    throw Error('Vehicle source dimensions mismatch for ' + id);
  }
  model.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const assign = (source: Material) => {
      const material = renderer.library.fromMaterial(source);
      if (!(material instanceof MeshStandardNodeMaterial)) throw Error('Expected authored PBR on ' + source.name);
      if(environment) material.envNode = environment;
      return material;
    };
    object.material = Array.isArray(object.material) ? object.material.map(assign) : assign(object.material);
    object.castShadow = object.receiveShadow = true;
  });
  model.name = 'Switchboard Studios · ' + id;
  model.position.copy(original.position);
  model.quaternion.copy(original.quaternion);
  const parent = original.parent!;
  parent.add(model);
  model.updateMatrixWorld(true);
  const axleCenter = (vehicle: Group) => {
    const center = new Vector3();
    const wheels=vehicle.userData.assetId==='coastal-work-pickup'
      ? vehicle.children.filter(child=>child.name==='pickup-wheel')
      : ['FL','FR','RL','RR'].map(corner=>vehicle.getObjectByName('BIOTA_Wheel_'+corner));
    if(wheels.length!==4||wheels.some(wheel=>!wheel))throw Error('Missing measured wheel pivot on '+vehicle.name);
    for(const wheel of wheels)center.add(parent.worldToLocal(wheel!.getWorldPosition(new Vector3())));
    return center.multiplyScalar(.25);
  };
  try {
    const delta = axleCenter(original).sub(axleCenter(model));
    model.position.x += delta.x;
    model.position.z += delta.z;
    model.updateMatrixWorld(true);
  } catch (error) {
    model.removeFromParent();
    throw error;
  }
  existing?.restore();
  original.visible = false;
  const removeReflection=reflections?.trackVehicle(model);
  applied.set(scene, { id, restore: () => {
    removeReflection?.();
    model.removeFromParent();
    original.visible = true;
  } });
}
