import assert from 'node:assert/strict';
import test from 'node:test';
import { makeCabbagePalm, makePalm } from '../src/vegetation/species';
import { validateGeometry } from '../src/tools/validation';

test('every planted Sabal form keeps its dry skirt above the ground and its tips supple', () => {
  const forms = [1373, 1452, 1531].map(makeCabbagePalm);
  try {
    for (const form of forms) {
      assert.deepEqual(validateGeometry(form.leaves), []);
      assert.deepEqual(validateGeometry(form.bark), []);
      const bounds = form.leaves.boundingBox!;
      assert.ok(bounds.min.y > .85, 'Dry straps cannot stretch through the planting bed');
      assert.ok(bounds.max.y - bounds.min.y > 3.3, 'Spears and hanging leaves occupy different crown layers');
      assert.ok(form.leaves.index!.count / 3 < 11500);
      const position = form.leaves.getAttribute('position'), bend = form.leaves.getAttribute('bend');
      let flexibleTips = 0;
      for (let i = 0; i < bend.count; i++) {
        assert.ok(bend.getX(i) >= 0 && bend.getX(i) <= 1);
        if (bend.getX(i) > position.getY(i) / form.height + .045) flexibleTips++;
      }
      assert.ok(flexibleTips > .2 * bend.count);
    }
    assert.equal(new Set(forms.map(form => form.leaves.index!.count)).size, forms.length);
  } finally {
    for (const form of forms) { form.bark.dispose(); form.leaves.dispose(); }
  }
});

test('the crown geometry preserves the crosswise folds within the pinnate palm budget', () => {
  for (const seed of [500, 501, 502, 503]) {
    const form = makePalm(seed, seed === 502, {texturedFronds: true});
    try {
      const positions = form.leaves.getAttribute('position'), uv = form.leaves.getAttribute('uv');
      const u = new Set(Array.from({length: positions.count}, (_, i) => uv.getX(i)));
      assert.equal(u.size, 5);
      assert.ok(form.leaves.index!.count / 3 <= 2350);
      assert.deepEqual(validateGeometry(form.leaves), []);
    } finally { form.bark.dispose(); form.leaves.dispose(); }
  }
});
