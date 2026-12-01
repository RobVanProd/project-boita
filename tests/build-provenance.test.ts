import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceProvenanceEligibility } from '../src/tools/validation';

const commit = '0123456789abcdef0123456789abcdef01234567';
const cleanCheckout = {commit, sourceDirty: false};

test('a matching clean checkout cannot approve a bundle built from uncommitted edits', () => {
  // A dirty build can remain in dist after the source edits are reverted. Both
  // HEAD strings then match, so commit equality alone misses this real failure.
  const result = sourceProvenanceEligibility({commit, sourceDirty: true}, cleanCheckout);
  assert.equal(result.eligible, false);
  assert.ok(result.blockers.some(reason => reason.includes('Served bundle was built from dirty')));
  assert.deepEqual(result.build, {commit, sourceDirty: true});
  assert.deepEqual(result.checkout, cleanCheckout);
});

test('build/source provenance fails closed for old bundles, unknown flags and mismatched revisions', () => {
  for (const sourceDirty of [undefined, null, true]) {
    assert.equal(sourceProvenanceEligibility({commit, sourceDirty}, cleanCheckout).eligible, false);
  }
  assert.equal(sourceProvenanceEligibility({commit, sourceDirty: false}, {commit, sourceDirty: null}).eligible, false);
  assert.equal(sourceProvenanceEligibility({commit, sourceDirty: false}, {commit, sourceDirty: true}).eligible, false);
  assert.equal(sourceProvenanceEligibility({commit: 'unknown', sourceDirty: false}, {commit: 'unknown', sourceDirty: false}).eligible, false);
  assert.equal(sourceProvenanceEligibility({commit: 'f'.repeat(40), sourceDirty: false}, cleanCheckout).eligible, false);
  assert.equal(sourceProvenanceEligibility({commit, sourceDirty: false}, cleanCheckout).eligible, true);
});
