import assert from 'node:assert/strict';
import test from 'node:test';
import transfer from '../assets/sky-transport.json';

test('downward airlight has a finite closed pole for each photographed sky', () => {
  for (const { downwardAirlight } of Object.values(transfer)) {
    assert.equal(downwardAirlight.length, 5);
    for (const ring of downwardAirlight) {
      assert.equal(ring.length, 8);
      for (const radiance of ring) {
        assert.equal(radiance.length, 3);
        assert(radiance.every(value => Number.isFinite(value) && value >= 0));
      }
    }
    const nadir = downwardAirlight[4];
    for (const radiance of nadir) assert.deepEqual(radiance, nadir[0]);
  }
});
