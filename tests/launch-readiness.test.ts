import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh } from 'three';
import { renderWithUnculledMeshes } from '../src/renderer/launch-readiness';

test('launch preparation draws visible parts once and restores culling before reseeding history', () => {
  const launch = new Group(), hidden = new Group();
  const deck = new Mesh(), uncullable = new Mesh(), stowed = new Mesh();
  hidden.visible = false;
  uncullable.frustumCulled = false;
  hidden.add(stowed);
  launch.add(deck, uncullable, hidden);
  let draws = 0, resets = 0;
  const count = renderWithUnculledMeshes(launch, () => {
    draws++;
    assert.deepEqual([deck, uncullable, stowed].map(part => part.frustumCulled), [false, false, true]);
  }, () => {
    resets++;
    assert.deepEqual([deck, uncullable, stowed].map(part => part.frustumCulled), [true, false, true]);
  });
  assert.deepEqual([count, draws, resets], [1, 1, 1]);
});

test('a failed launch draw restores culling and history before propagating the renderer error', () => {
  const deck = new Mesh();
  let reset = false;
  assert.throws(() => renderWithUnculledMeshes(deck, () => { throw new Error('submission failed'); }, () => {
    assert.equal(deck.frustumCulled, true);
    reset = true;
  }), /submission failed/);
  assert.equal(reset, true);
});
