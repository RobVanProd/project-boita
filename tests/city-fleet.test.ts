import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Texture, Vector3 } from 'three';
import { CityFleet, loadCityFleet, repairCityTangents, type CityFleetManifest } from '../src/world/city-fleet';

import { prepareCityLampGeometry } from '../src/world/city-lamps';

test('City traffic registers front and rear emitters independently on shared transformed lamp geometry', () => {
  const material = new MeshStandardMaterial({emissiveMap: new Texture()});
  material.name = 'test_m_veh_bulb';
  const root = new Group();
  const geometry = new BoxGeometry(.2, .2, .2);
  const front = new Mesh(geometry, material), rear = new Mesh(geometry, material);
  front.position.z = 2;
  rear.position.z = -2;
  root.add(front, rear);
  assert.equal(prepareCityLampGeometry(root), false);
  for (const [mesh, side] of [[front, 1], [rear, 0]] as const) {
    const attribute = mesh.geometry.getAttribute('cityLampFront');
    assert.ok(attribute.array instanceof Float32Array);
    assert.ok(Array.from(attribute.array).every(v => v === side));
  }
  material.userData.biotaLampMask = {runningAlpha: true};
  assert.equal(prepareCityLampGeometry(root), true);
});

test('City Sample traffic turns and rolls each wheel in its authored local axes without moving the parked clone', () => {
  const wheel = new Group();
  wheel.name = 'wheel_FL';
  wheel.rotation.z = .5;
  const scene = new Group();
  scene.add(wheel);
  const lens = new MeshStandardMaterial({color:0x990400});
  lens.name='MI_Veh_Glass_Red';
  const lamp = new Mesh(new BoxGeometry(.3,.12,.04),lens);
  lamp.name='tail section';
  scene.add(lamp);
  const model: CityFleetManifest['vehicles'][number] = {
    id:'sedan', file:'sedan.glb', sourceAsset:'/Game/CitySampleVehicles/TestSedan',
    sha256:'0'.repeat(64), wheelbase:2.8, dimensions:[2,1.5,4.6],
    wheels:[{name:wheel.name,front:true,center:[-.85,.35,1.4],radius:.35,spinAxis:[0,0,1],steerAxis:[1,0,0]}],
  };
  const fleet = new CityFleet([{scene,model}]);
  const moving = fleet.instantiate(0), parked = fleet.instantiate(1);
  moving.advanceWheels(.7,.12);
  moving.setBrakeIntensity(1.6);
  const movingLens=(moving.group.getObjectByName(lamp.name) as Mesh).material as MeshStandardMaterial;
  const parkedLens=(parked.group.getObjectByName(lamp.name) as Mesh).material as MeshStandardMaterial;
  assert.equal(movingLens.emissiveIntensity,1.6);
  assert.equal(parkedLens.emissiveIntensity,.09);
  const expected = wheel.quaternion.clone()
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),Math.atan2(2.8*.12,1+.85*.12)))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),2));
  assert.ok(expected.angleTo(moving.group.getObjectByName(wheel.name)!.quaternion)<1e-7);
  assert.ok(wheel.quaternion.angleTo(parked.group.getObjectByName(wheel.name)!.quaternion)<1e-7);
  assert.equal(fleet.assetRecords[0].count,2);
  assert.equal(fleet.assetRecords[0].source,'Epic Games / City Sample Vehicles / '+model.sourceAsset);
});
test('City Sample traffic rejects corrupted model bytes before scene construction', async () => {
  const model:CityFleetManifest['vehicles'][number]={id:'vehicle02',file:'vehicle02.glb',sourceAsset:'/Game/CitySampleVehicles/vehicle02',
    sha256:'0'.repeat(64),dimensions:[2,1.55,4],wheelbase:2.8,wheels:[]};
  await assert.rejects(loadCityFleet({version:1,vehicles:[model]},async()=>new ArrayBuffer(4)),/checksum failed/);
});

test('zero vehicle tangents recover a valid chart direction without changing shared authored vertices',()=>{
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
  geo.setAttribute('normal',new Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));
  geo.setAttribute('uv',new Float32BufferAttribute([0,0,0,1,1,0],2));geo.setIndex([0,1,2]);
  const source=new Float32BufferAttribute([0,0,0,1,0,1,0,-1,0,1,0,-1],4);
  geo.setAttribute('tangent',source);repairCityTangents(geo);
  const t=geo.getAttribute('tangent');
  assert.deepEqual([t.getX(0),t.getY(0),t.getZ(0),t.getW(0)],[0,1,0,-1]);
  assert.equal(source.getY(0),0);assert.deepEqual(Array.from(t.array).slice(4),Array.from(source.array).slice(4));
  geo.setAttribute('tangent',source);geo.setAttribute('uv',new Float32BufferAttribute([0,0,0,0,0,0],2));
  repairCityTangents(geo);
  const a=geo.getAttribute('tangent'),n=geo.getAttribute('normal');
  assert.ok(Math.abs(new Vector3().fromBufferAttribute(a,0).dot(new Vector3().fromBufferAttribute(n,0)))<1e-6);
  assert.ok(Math.abs(new Vector3().fromBufferAttribute(a,0).length()-1)<1e-6);
});
test('City pickup changes paint geometry independently per vehicle with hysteresis and shared material', () => {
  const material=new MeshStandardMaterial();
  material.name='body';
  const base=new BoxGeometry(), detail=new BoxGeometry(1,1,1,3,3,3);
  const panel=new Mesh(base,material);
  panel.name='panel';
  const scene=new Group();scene.add(panel);
  const model:CityFleetManifest['vehicles'][number]={id:'city-04',sourceAsset:'pickup',file:'pickup.glb',
    sha256:'0'.repeat(64),wheelbase:2.8,wheels:[],dimensions:[2,1.5,4.6]};
  const fleet=new CityFleet([{scene,model}],new Map([[material.name,detail]]));
  const near=fleet.instantiate(0),far=fleet.instantiate(1);
  far.group.position.x=80;
  const a=near.group.getObjectByName('panel') as Mesh, b=far.group.getObjectByName('panel') as Mesh;
  for(const [distance,geometry] of [[35,base],[28,detail],[34,detail],[37,base]] as const){
    fleet.updateDetail(new Vector3(distance,0,0));
    assert.equal(a.geometry,geometry);assert.equal(b.geometry,base);assert.equal(a.material,material);
    const observed=fleet.inspectDetail();
    assert.deepEqual(observed.map(d=>d.slot),[0,1]);
    assert.equal(observed[0].panels[0].triangles,geometry.index!.count/3);
    assert.deepEqual(observed.map(d=>d.panels[0].variant),[geometry===detail?'close':'standard','standard']);
  }
});
