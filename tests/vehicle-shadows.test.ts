import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BackSide, BoxGeometry, DoubleSide, FrontSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Texture, Vector3,
} from 'three';
import { batchSettlementCasters, batchVehicleCasters, RIGID_SHADOW_LAYER } from '../src/renderer/vehicle-shadows';

test('vehicle shadow triangles follow their rigid parent and preserve culling and excluded casters', () => {
  const car = new Group(), wheel = new Group();
  car.add(wheel);
  const opaque = new MeshStandardMaterial(), bothSides = new MeshBasicMaterial({ side: DoubleSide });
  function add(material: MeshBasicMaterial | MeshStandardMaterial, x: number) {
    const mesh = new Mesh(new BoxGeometry(.2, .2, .3), material);
    mesh.castShadow = true;
    mesh.position.x = x;
    wheel.add(mesh);
    return mesh;
  }
  const solids = [add(opaque, 1), add(opaque, -1), add(bothSides, 2), add(bothSides, -2)];
  const glass = add(new MeshStandardMaterial({ transparent: true, opacity: .3 }), 0);
  const mapped = add(new MeshStandardMaterial({ map: new Texture() }), 3);
  const mirrored = add(opaque, 4);
  mirrored.scale.x = -1;
  const rear = add(new MeshBasicMaterial({ shadowSide: BackSide }), 0);
  batchVehicleCasters(car);
  const proxies = wheel.children.filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.layers.isEnabled(RIGID_SHADOW_LAYER));
  assert.equal(proxies.length, 2);
  assert.ok(solids.every(mesh => !mesh.castShadow));
  assert.ok([glass, mapped, mirrored, rear].every(mesh => mesh.castShadow));
  assert.ok(proxies.every(mesh => !new PerspectiveCamera().layers.test(mesh.layers)));
  const shadowCamera = new OrthographicCamera();
  shadowCamera.layers.enable(RIGID_SHADOW_LAYER);
  assert.ok(proxies.every(mesh => shadowCamera.layers.test(mesh.layers)));
  wheel.position.set(1, .6, -2); wheel.rotation.x = .9;
  car.position.set(4, 6, -9); car.rotation.y = .4; car.updateMatrixWorld(true);
  for (const [i, side] of [FrontSide, DoubleSide].entries()) {
    const proxy = proxies.find(mesh => (mesh.material as MeshBasicMaterial).side === side)!;
    const originals = solids.slice(i * 2, i * 2 + 2);
    let cursor = 0;
    for (const src of originals) {
      for (const index of src.geometry.index!.array) {
        const expected = new Vector3().fromBufferAttribute(src.geometry.getAttribute('position'), index).applyMatrix4(src.matrixWorld);
        const actual = new Vector3().fromBufferAttribute(proxy.geometry.getAttribute('position'), proxy.geometry.index!.getX(cursor++)).applyMatrix4(proxy.matrixWorld);
        assert.ok(expected.distanceTo(actual) < 1e-6);
      }
    }
    assert.equal(cursor, proxy.geometry.index!.count);
  }
});

test('settlement shadow batching leaves animated fixtures and cutouts independent', () => {
  const settlement = new Group(), fixture = new Group();
  settlement.add(fixture);
  function caster(parent: Group, material: MeshBasicMaterial) {
    const mesh = new Mesh(new BoxGeometry(), material);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const material = new MeshBasicMaterial();
  const walls = [caster(settlement, material), caster(settlement, material)];
  const cutout = caster(settlement, new MeshBasicMaterial({ alphaTest: .5 }));
  const moving = [caster(fixture, material), caster(fixture, material)];
  batchSettlementCasters(settlement);
  assert.ok(walls.every(mesh => !mesh.castShadow));
  assert.ok([cutout, ...moving].every(mesh => mesh.castShadow));
  assert.equal(fixture.children.length, 2);
  const proxy = settlement.getObjectByName('rigid-building-shadow') as Mesh;
  assert.ok(proxy?.castShadow && proxy.layers.isEnabled(RIGID_SHADOW_LAYER));
  assert.equal(proxy.geometry.index?.count, walls.reduce((n, mesh) => n + mesh.geometry.index!.count, 0));
});
