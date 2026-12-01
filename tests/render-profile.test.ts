import test from 'node:test';
import assert from 'node:assert/strict';
import { getRenderProfile, isRenderQuality, selectInitialRenderProfile } from '../src/renderer/render-profile';

const phone = { coarsePointer: true, maxTouchPoints: 5, width: 390, height: 844 };
const desktop = { coarsePointer: false, maxTouchPoints: 0, width: 1920, height: 1080 };

test('explicit quality preserves benchmark and user choices on every device hint', () => {
  for (const quality of ['high', 'inspection', 'mobile'] as const) {
    for (const hints of [phone, desktop]) {
      assert.deepEqual(selectInitialRenderProfile(quality, hints), { quality, reason: 'explicit-query' });
    }
  }
  for (const invalid of [null, undefined, '', 'auto', 'High', 'constructor']) assert.equal(isRenderQuality(invalid), false);
});

test('mobile default requires both compact dimensions and a touch or coarse pointer hint', () => {
  assert.deepEqual(selectInitialRenderProfile(null, phone), { quality: 'mobile', reason: 'compact-touch-default' });
  assert.deepEqual(selectInitialRenderProfile(null, { ...desktop, width: 820, height: 1180, maxTouchPoints: 1 }),
    { quality: 'mobile', reason: 'compact-touch-default' });
  // Rotating the same device does not change its initial profile policy.
  assert.equal(selectInitialRenderProfile(null, { ...phone, width: 1180, height: 820, maxTouchPoints: 0 }).quality, 'mobile');
  assert.deepEqual(selectInitialRenderProfile(null, { ...desktop, width: 390, height: 844 }), { quality: 'high', reason: 'default-high' });
  assert.equal(selectInitialRenderProfile(null, { ...phone, width: 821, height: 1180 }).quality, 'high');
  assert.deepEqual(selectInitialRenderProfile('unrecognized', desktop), { quality: 'high', reason: 'default-high' });
  for (const width of [0, -1, NaN, Infinity]) assert.equal(selectInitialRenderProfile(null, { ...phone, width }).quality, 'high');
});

test('desktop quality and inspection retain their established shadow and antialiasing contracts', () => {
  const high = getRenderProfile('high'), inspection = getRenderProfile('inspection');
  assert.equal(high.temporalAA, true);
  assert.equal(high.screenSpaceIndirectLight, true);
  assert.equal(high.bloom, true);
  assert.equal(high.samples, 0);
  assert.equal(inspection.temporalAA, false);
  assert.equal(inspection.screenSpaceIndirectLight, false);
  assert.equal(inspection.bloom, false);
  assert.equal(inspection.samples, 4);
  for (const profile of [high, inspection]) {
    assert.equal(profile.shadowCascades, 3);
    assert.equal(profile.shadowMapSize, 2048);
    assert.equal(profile.shadowMaxFar, 360);
  }
});

test('mobile has an explicit smaller shadow budget and no temporal or screen GI claim', () => {
  const mobile = getRenderProfile('mobile'), high = getRenderProfile('high');
  assert.equal(mobile.samples, 4);
  assert.equal(mobile.temporalAA, false);
  assert.equal(mobile.screenSpaceIndirectLight, false);
  assert.equal(mobile.bloom, false);
  assert.equal(mobile.shadowCascades, 1);
  assert.equal(mobile.shadowMapSize, 1024);
  assert.equal(mobile.shadowMaxFar, 160);
  assert.equal(mobile.shadowCascades * mobile.shadowMapSize ** 2,
    high.shadowCascades * high.shadowMapSize ** 2 / 12);
  assert.ok(Object.isFrozen(mobile));
});
