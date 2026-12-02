import { Box3, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { createLaunch } from '../src/water/boat';
import { fitLaunchCanvas, fitOutboard } from '../src/water/launch-equipment';
import { strict as assert } from 'node:assert';
import test from 'node:test';

test('the finished launch shares its coatings and keeps its seven rigid draws', () => {
  const launch = createLaunch();
  const parts = launch.children as Mesh[];
  assert.equal(parts.length, 7);
  assert.equal(parts.filter((p) => (p.material as MeshStandardMaterial).transparent).length, 1);
  const size = new Box3().setFromObject(launch).getSize(new Vector3()).toArray();
  size.forEach((m, i) => assert.ok(Math.abs(m - launch.userData.dimensions[i]) < 0.006));
  const paint = launch.getObjectByName('Painted hull') as Mesh;
  assert.ok((paint.material as MeshStandardMaterial).vertexColors);
  for (const part of parts) part.geometry.dispose();
});

test('the cowling intake has real depth and the propeller clears the plate', () => {
  const parts = new Group(),
    paint = new MeshStandardMaterial(),
    gasket = new MeshStandardMaterial();
  const metal = new MeshStandardMaterial();
  fitOutboard(parts, paint, gasket, metal);
  parts.updateMatrixWorld(true);
  const shoot = (y: number) =>
    new Raycaster(new Vector3(0.036, y, -3.8), new Vector3(0, 0, 1)).intersectObjects(parts.children)[0];
  const mouth = shoot(0.646),
    lower = shoot(0.607),
    upper = shoot(0.675);
  assert.equal(mouth.object.name, 'Intake cavity');
  assert.equal(lower.object.name, 'Enamel outboard cover');
  assert.equal(upper.object.name, 'Enamel outboard cover');
  assert.ok(mouth.distance > (lower.distance + upper.distance) * 0.5 + 0.027);
  const blades = parts.children.filter((p) => p.name === 'Cupped propeller blade');
  assert.equal(blades.length, 3);
  const reach = new Box3();
  for (const blade of blades) reach.expandByObject(blade);
  const plate = new Box3().setFromObject(parts.getObjectByName('Anti-ventilation plate')!);
  assert.ok(reach.max.y < plate.min.y - 0.011);
  assert.ok(reach.min.y > -0.651);
  assert.ok(reach.max.x - reach.min.x > 0.27);
  for (const m of parts.children as Mesh[]) m.geometry.dispose();
  paint.dispose();
  gasket.dispose();
  metal.dispose();
});

test('the canvas rests above the transverse bows with visible crown and tension sag', () => {
  const parts = new Group(),
    fabric = new MeshStandardMaterial(),
    metal = new MeshStandardMaterial();
  fitLaunchCanvas(parts, fabric, metal);
  const cover = parts.getObjectByName('Tensioned canvas') as Mesh;
  const height = (x: number, z: number) =>
    new Raycaster(new Vector3(x, 3, z), new Vector3(0, -1, 0)).intersectObject(cover)[0].point.y;
  assert.ok(height(0, -0.05) - height(0.79, -0.05) > 0.07);
  assert.ok(height(0, -0.44) - height(0, -0.05) > 0.009);
  for (const m of parts.children as Mesh[]) m.geometry.dispose();
  fabric.dispose();
  metal.dispose();
});
