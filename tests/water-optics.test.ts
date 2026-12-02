import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh } from 'three';
import { CoastalWaterMaterial } from '../src/water/material';
import { createWater } from '../src/water';
import { layout } from '../src/world/layout';
import { DOWNWELLING_PATH_PER_DEPTH, DOWNWELLING_SURFACE_TRANSMITTANCE, WATER_EXTINCTION_PER_METRE, WATER_IOR, WATER_SCATTERING_ALBEDO, WATER_TO_AIR_RADIANCE, waterColumnOptics } from '../src/water/optics';

test('the interface conserves radiance over corresponding air and underwater cones', () => {
  const f0 = ((WATER_IOR - 1) / (WATER_IOR + 1)) ** 2;
  let entered = 0;
  for (let i = 0; i < 4096; i++) {
    const mu = (i + .5) / 4096;
    entered += 2 * mu * (1 - f0) * (1 - (1 - mu) ** 5) / 4096;
    // Snell's law maps the same projected solid angle to different cones.
    const internalSine = Math.sqrt(1 - mu * mu) / WATER_IOR;
    assert.ok(Math.abs(WATER_TO_AIR_RADIANCE * (1 - mu * mu) - internalSine ** 2) < 1e-12);
  }
  assert.ok(Math.abs(entered - DOWNWELLING_SURFACE_TRANSMITTANCE) < 1e-8);
  assert.ok(WATER_TO_AIR_RADIANCE * DOWNWELLING_SURFACE_TRANSMITTANCE < 1);
});

test('bottom light and scattered light follow both underwater paths', () => {
  for (const [depth, viewCosine] of [[0, 1], [.12, .75], [2.3, .92], [14, .70]]) {
    const path = depth / viewCosine;
    const {transmittance, bottomTransmittance, scatterWeight} = waterColumnOptics(path, depth);
    for (const [i, k] of WATER_EXTINCTION_PER_METRE.entries()) {
      const bottom = Math.exp(-k * depth * DOWNWELLING_PATH_PER_DEPTH) * transmittance[i];
      assert.ok(Math.abs(bottomTransmittance[i] - bottom) < 1e-12);
      // Independent midpoint integration over depth, including the light
      // surviving to each sample and the light surviving back to the eye.
      const step = path / 4096;
      let scattered = 0;
      for (let n = 0; n < 4096; n++) {
        const s = (n + .5) * step;
        const incoming = Math.exp(-k * s * viewCosine * DOWNWELLING_PATH_PER_DEPTH);
        scattered += incoming * Math.exp(-k * s) * k * WATER_SCATTERING_ALBEDO[i] * step;
      }
      assert.ok(Math.abs(scattered - scatterWeight[i]) < 1e-8);
      assert.ok(bottomTransmittance[i] + scatterWeight[i] <= 1);
    }
  }
});

test('the refractive interface contributes zero surface diffuse to the transport buffer', () => {
  const water = createWater(layout);
  try {
    const ocean = water.group.getObjectByName('Continuous analytic coastal surface') as Mesh;
    const surface = ocean.material;
    assert.ok(surface instanceof CoastalWaterMaterial);
    assert.deepEqual(surface.color.toArray(), [0, 0, 0]);
    assert.equal(surface.colorNode, null);
    assert.equal(surface.transmission, 1);
    assert.equal(surface.ior, WATER_IOR);
  } finally {
    water.dispose?.();
  }
});
