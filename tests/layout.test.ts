import test from 'node:test';
import assert from 'node:assert/strict';
import { seededRandom } from '../src/core/random';
import { layout } from '../src/world/layout';
import { CAMERA_PRESETS, REVIEW_ROUTE } from '../src/tools/presets';

test('world uses a connected, correctly scaled 330 m road with stable elevation', () => {
  assert.ok(layout.roadLength >= 250 && layout.roadLength <= 350);
  assert.ok(layout.roadHalfWidth >= 3 && layout.roadHalfWidth <= 3.7);
  let previous: number | undefined;
  for (let z = -layout.roadLength / 2; z <= layout.roadLength / 2; z += 0.5) {
    const x = layout.roadX(z);
    if (previous !== undefined) assert.ok(Math.abs(x - previous) < 0.1, 'Road centre must be spatially continuous.');
    previous = x;
    for (const offset of [-layout.roadHalfWidth, 0, layout.roadHalfWidth]) {
      assert.ok(Math.abs(layout.heightAt(x + offset, z) - 2.65) < 1e-10);
      assert.equal(layout.isReserved(x + offset, z), true, 'Plant exclusion must contain the road.');
    }
  }
});

test('sea floor slopes away from shore and terrain remains finite', () => {
  for (let z = -230; z <= 230; z += 7) {
    const shore = layout.shoreX(z);
    assert.ok(layout.heightAt(shore + 50, z) < layout.heightAt(shore + 3, z));
    assert.ok(layout.heightAt(shore + 3, z) < 0);
    assert.equal(layout.isReserved(shore + 3, z), true, 'Plants cannot be scattered into ocean.');
    for (let x = -240; x <= 240; x += 7) assert.ok(Number.isFinite(layout.heightAt(x, z)));
  }
});

test('lot and marina footprints exclude procedural vegetation', () => {
  for (let x = -69; x <= -13; x += 4) for (let z = -53; z <= 10; z += 4) assert.equal(layout.isReserved(x, z), true);
  for (let x = -16; x <= 13; x += 3) for (let z = 27; z <= 86; z += 4) assert.equal(layout.isReserved(x, z), true);
  assert.equal(layout.isReserved(-100, 100), false, 'Exclusion mask should still leave inland plant habitat.');
});

test('placement random stream is deterministic and seed-sensitive', () => {
  const a = seededRandom(layout.seed);
  const b = seededRandom(layout.seed);
  const c = seededRandom(layout.seed + 1);
  const first = Array.from({ length: 4096 }, a);
  assert.deepEqual(first, Array.from({ length: 4096 }, b));
  assert.notDeepEqual(first.slice(0, 20), Array.from({ length: 20 }, c));
  assert.ok(first.every((n) => n >= 0 && n < 1));
  const mean = first.reduce((sum, n) => sum + n, 0) / first.length;
  assert.ok(mean > 0.45 && mean < 0.55);
});

test('all reference camera categories and continuous route are defined', () => {
  assert.deepEqual(CAMERA_PRESETS.map((p) => p.id), ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7']);
  for (const preset of CAMERA_PRESETS) {
    assert.ok([...preset.position, ...preset.target, preset.fov, preset.near, preset.far].every(Number.isFinite));
    assert.ok(preset.near > 0 && preset.far > preset.near);
    assert.ok(preset.fov >= 35 && preset.fov <= 75);
    assert.ok(preset.reference.length > 0);
  }
  assert.equal(CAMERA_PRESETS.find((p) => p.id === 'V2')?.position[1], 2.65 + 1.65);
  assert.equal(CAMERA_PRESETS.find((p) => p.id === 'V5')?.requiresVehicleCamera, true);
  assert.equal(REVIEW_ROUTE[0].seconds, 0);
  assert.equal(REVIEW_ROUTE.at(-1)?.seconds, 60);
  for (let i = 1; i < REVIEW_ROUTE.length; i++) assert.ok(REVIEW_ROUTE[i].seconds > REVIEW_ROUTE[i - 1].seconds);
});
