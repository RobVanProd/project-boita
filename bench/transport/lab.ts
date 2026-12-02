import {
  Box3, BoxGeometry, BufferGeometry, Color, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, type Object3D, PerspectiveCamera, Scene, SphereGeometry, Vector3,
} from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Weather } from '../../src/core/types';
import { buildTransportFixture } from './fixture';

// Longitudinal station through the actual yellow pickup and the two existing trunks.
// Crown geometry is selected by trunk ownership so both trees retain their silhouettes.
export const LAB_BOUNDS = new Box3(new Vector3(-39, 1, -26.8), new Vector3(-22, 28, -16.8));
export const LAB_VIEWS = {
  overview: { eye: [-50, 7.2, -12.4], target: [-30.5, 6, -22.4], fov: 45 },
  pickup: { eye: [-29.8, 4.35, -17.7], target: [-34.15, 3.58, -23.3], fov: 45 },
  verge: { eye: [-33.0, 3.60, -18.9], target: [-29.1, 2.90, -23.1], fov: 44 },
  seam: { eye: [-30.8, 3.36, -21.4], target: [-29.65, 2.79, -22.8], fov: 43 },
  canopy: { eye: [-34, 4.05, -20.3], target: [-25.3, 8.8, -24.3], fov: 48 },
  chart: { eye: [-31.95, 3.88, -17.75], target: [-30.15, 3.28, -19.15], fov: 38 },
} as const;
export type LabView = keyof typeof LAB_VIEWS;
export function setLabCamera(camera: PerspectiveCamera, view: LabView, aspect: number) {
  const pose = LAB_VIEWS[view];
  camera.position.fromArray(pose.eye);
  camera.up.set(0, 1, 0);
  camera.lookAt(new Vector3().fromArray(pose.target));
  camera.fov = pose.fov;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

// Original digital reflectance targets, specified in scene-linear sRGB / D65.
const patches = [
  [.03,.03,.03], [.09,.09,.09], [.18,.18,.18], [.36,.36,.36], [.60,.60,.60], [.85,.85,.85],
  [.44,.06,.04], [.07,.28,.07], [.04,.10,.42], [.58,.39,.05], [.36,.08,.25], [.05,.32,.34],
] as const;

export function buildRoadLab(scene: Scene, camera: PerspectiveCamera, weather: Weather, options: {authoredTangents?: boolean} = {}) {
  scene.updateMatrixWorld(true);
  const traffic=scene.getObjectByName('Coastal traffic and parked vehicles');
  const station=new Vector3(-34.1,2.7,-23);
  const subject=traffic?.children.filter(car=>car.visible && car.isObject3D &&
    (car.userData.cityVehicleId==='city-04' || car.userData.assetId==='coastal-work-pickup' || car.name.startsWith('Switchboard Studios')) &&
    car.getWorldPosition(new Vector3()).distanceTo(station)<4);
  if(subject?.length!==1)throw Error('Expected one vehicle at the ten-metre station');
  const vehicleMeshes=new Set<Object3D>();
  subject[0].traverseVisible(mesh=>vehicleMeshes.add(mesh));
  const fixture = buildTransportFixture(scene, camera, weather, {
    authoredTangents: options.authoredTangents ?? true, bounds: LAB_BOUNDS, vehicleMeshes, wholeTrees: ['Coastal live oak', 'Cabbage palm'],
  });
  const { group, audit } = fixture;
  group.name = 'Ten-metre roadside photorealism lab';
  const direction = -Math.PI * .27;
  const center = new Vector3(-30.15, 3.40, -19.15);
  function add(name: string, geometry: BufferGeometry, material: MeshStandardMaterial | MeshPhysicalNodeMaterial, x: number, y: number, z: number) {
    const mesh = new Mesh(geometry.index ? geometry.toNonIndexed() : geometry, material);
    material.name = name;
    mesh.geometry.rotateY(direction);
    const offset = new Vector3(x,y,z).applyAxisAngle(new Vector3(0,1,0), direction).add(center);
    mesh.geometry.translate(offset.x,offset.y,offset.z);
    mesh.name = name;
    mesh.userData.sourceMaterial = name;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    audit.selected.push({name, material:name, triangles:mesh.geometry.attributes.position.count/3, leaf:false});
  }
  const matte = (r:number,g=r,b=r) => new MeshPhysicalMaterial({color:new Color(r,g,b),roughness:1,specularIntensity:0});
  add('Calibration | chart backing',new BoxGeometry(.90,.36,.025),matte(.018),0,0,0);
  add('Calibration | chart post',new BoxGeometry(.043,.42,.043),matte(.10),0,-.389,-.025);
  patches.forEach(([r,g,b],i) => add('Calibration | reflectance patch '+(i+1),
    new BoxGeometry(.13,.13,.004),matte(r,g,b),((i%6)-2.5)*.145,i<6?.077:-.077,.016));
  add('Calibration | 18 percent diffuse sphere',new SphereGeometry(.15,48,32),matte(.18),-.65,-.425,.04);
  const chrome = new MeshPhysicalNodeMaterial({color:new Color(.93,.93,.93),roughness:.055,metalness:1});
  // Use the street probe already assigned to the pickup. Its finite parallax volume
  // includes both calibration spheres and the entire vehicle at this station.
  scene.traverse(object=>{
    if(chrome.envNode||!(object instanceof Mesh))return;
    const paint=(Array.isArray(object.material)?object.material:[object.material])
      .find(m=>m instanceof MeshStandardNodeMaterial && m.userData.cityVehiclePaint && m.envNode);
    if(paint)chrome.envNode=paint.envNode;
  });
  add('Calibration | chrome sphere',new SphereGeometry(.15,64,40),chrome,.65,-.425,.04);
  const view = new URLSearchParams(location.search).get('labView') ?? 'overview';
  setLabCamera(camera,Object.hasOwn(LAB_VIEWS,view)?view as LabView:'overview',16/9);
  return fixture;
}
