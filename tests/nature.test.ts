import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleWater, sampleWaveHeight, WAVE_COMPONENTS, MICRO_WAVES, waveWindScale, boatPosition } from '../src/water/waves';
import { shoreX, heightAt } from '../src/world/layout';
import { Box3 } from 'three';
import { createLaunch } from '../src/water/boat';
import { makePalm, makeBroadleaf, makeGrass } from '../src/vegetation/species';
import { validateGeometry } from '../src/tools/validation';

test('analytic water slopes agree with independent finite differences, including shore attenuation', () => {
  const epsilon = 1e-4;
  for (const z of [-80, 0, 71]) for (const offset of [.1, 3, 12.9, 20, 110]) for (const time of [0, 42, 150.5]) {
    const x = shoreX(z) + offset;
    const sample = sampleWater(x, z, time, 1.3);
    const dx = (sampleWaveHeight(x + epsilon, z, time, 1.3) - sampleWaveHeight(x - epsilon, z, time, 1.3)) / (2 * epsilon);
    const dz = (sampleWaveHeight(x, z + epsilon, time, 1.3) - sampleWaveHeight(x, z - epsilon, time, 1.3)) / (2 * epsilon);
    assert.ok(Math.abs(dx - sample.slopeX) < 1e-7, `Wave x slope disagrees at ${x},${z},${time}`);
    assert.ok(Math.abs(dz - sample.slopeZ) < 1e-7, `Wave z slope disagrees at ${x},${z},${time}`);
    assert.ok(Math.abs(Math.hypot(...sample.normal) - 1) < 1e-12);
    assert.ok(sample.normal[1] > 0);
  }
});

test('wave envelope is bounded and continuous at shoreline and camera times', () => {
  const bound = WAVE_COMPONENTS.reduce((sum, wave) => sum + wave.amplitude, 0) * waveWindScale(2);
  for (let z = -160; z < 160; z += 13) {
    const x = shoreX(z);
    assert.equal(Math.abs(sampleWaveHeight(x, z, 42)), 0);
    assert.equal(Math.abs(sampleWaveHeight(x - 1, z, 42)), 0);
    assert.ok(Math.abs(sampleWaveHeight(x + .001, z, 42)) < 1e-7);
    for (let t = 0; t < 200; t += 7.31) {
      const sample = sampleWater(x + 32, z, t, 2);
      assert.ok(Number.isFinite(sample.height) && Math.abs(sample.height) <= bound + 1e-12);
      assert.ok(Math.abs(sampleWaveHeight(x + 32, z, t + 1e-4, 2) - sample.height) < .001);
    }
  }
  assert.ok(new Set(WAVE_COMPONENTS.map((wave) => wave.wavelength)).size >= 4);
  assert.ok(Math.max(...WAVE_COMPONENTS.map((wave) => wave.wavelength)) / Math.min(...MICRO_WAVES.map((wave) => wave.wavelength)) > 100);
});

test('boat speed and heading follow actual path derivatives and stay clear of shore', () => {
  const epsilon = 1e-3;
  const launch = createLaunch();
  const nominalDraft = -new Box3().setFromObject(launch).min.y;
  const waveEnvelope = WAVE_COMPONENTS.reduce((sum, wave) => sum + wave.amplitude, 0) * waveWindScale(2);
  // The real sandbank is intentionally shallow. Require one metre below the
  // nominal keel even at the maximum downward wave displacement, not deep water.
  const minimumMeanDepth = nominalDraft + waveEnvelope + 1;
  for (let time = 0; time <= 400; time += 2.7) {
    const p = boatPosition(time), previous = boatPosition(time - epsilon), next = boatPosition(time + epsilon);
    const vx = (next.x - previous.x) / (2 * epsilon), vz = (next.z - previous.z) / (2 * epsilon);
    assert.ok(Math.abs(Math.hypot(vx, vz) - p.speed) < 1e-8);
    assert.ok(Math.abs(Math.sin(p.heading) - vx / p.speed) < 1e-8);
    assert.ok(Math.abs(Math.cos(p.heading) - vz / p.speed) < 1e-8);
    assert.ok(p.x - shoreX(p.z) > 40);
    assert.ok(-heightAt(p.x, p.z) > minimumMeanDepth, `Insufficient nominal keel clearance at time ${time}`);
  }
  launch.traverse((object) => {
    if ('geometry' in object) (object.geometry as import('three').BufferGeometry).dispose();
  });
});

test('original plant meshes have finite indexed geometry, repeatable seed and anchored root bend', () => {
  const palm = makePalm(42), palmAgain = makePalm(42);
  assert.deepEqual(palm.bark.getAttribute('position').array, palmAgain.bark.getAttribute('position').array);
  assert.deepEqual(palm.leaves.getAttribute('position').array, palmAgain.leaves.getAttribute('position').array);
  const plants = [palm, palmAgain, makePalm(7, true), makeBroadleaf(12, 'oak'), makeBroadleaf(13, 'grape'), makeBroadleaf(14, 'scrub')];
  const geometries = [...plants.flatMap((plant) => [plant.bark, plant.leaves]), makeGrass(42), makeGrass(43, true)];
  for (const geometry of geometries) {
    assert.deepEqual(validateGeometry(geometry), []);
    const bend = geometry.getAttribute('bend');
    assert.ok(bend && [...bend.array].every((n) => n >= 0 && n <= 1));
    geometry.dispose();
  }
  const rootBend = palm.bark.getAttribute('bend');
  // The tilted tube's first ring has sub-millimetre vertical variation around its rooted centre.
  assert.ok(rootBend.getX(0) < 1e-4);
  assert.ok(palm.height >= 10 && palm.height <= 14);
});
