import assert from 'node:assert/strict';
import test from 'node:test';
import { DataUtils } from 'three';
import { clamp } from '../src/core/random';
import { layout } from '../src/world/layout';
import { createShoreWash, SHORE_WASH_REACH, SHORE_WASH_SEGMENTS } from '../src/water/shore-wash';
import { sampleWaveHeight } from '../src/water/waves';

test('surface wash reproduces the original surveyed breaker band and seeks deterministically', () => {
  const contact = (z:number)=>layout.shoreX(z)+Math.sin(z/31)*2.8-.34;
  const foam = createShoreWash(layout, contact);
  const read = foam.map.image.data!;
  try {
    for(const [time,wind] of [[42,.7],[43.6,1.4],[104,.15]]) {
      const previousVersion=foam.map.version;
      foam.update(time,wind);
      assert.equal(foam.map.version,previousVersion+1);
      for(let i=0;i<=SHORE_WASH_SEGMENTS;i++){
        const z=-SHORE_WASH_REACH+i/SHORE_WASH_SEGMENTS*(2*SHORE_WASH_REACH);
        const crest=sampleWaveHeight(layout.shoreX(z)+9,z,time-.8,wind);
        const pulse=clamp(.43+crest*5.3,0,1);
        const centre=contact(z)+2.5-1.6*pulse;
        const encodedCentre=DataUtils.fromHalfFloat(read[2*i])+layout.shoreX(0);
        const encodedPulse=DataUtils.fromHalfFloat(read[2*i+1]);
        assert.ok(Math.abs(encodedCentre-centre)<.009,'Half-float centre error must stay below 9 mm');
        assert.ok(Math.abs(encodedPulse-pulse)<.0005);
      }
    }
    foam.update(42,.7);
    const frozen=read.slice();
    foam.update(43.6,.7);
    assert.notDeepEqual(read,frozen);
    foam.update(42,.7);
    assert.deepEqual(read,frozen);
  } finally {
    foam.map.dispose();
  }
});
