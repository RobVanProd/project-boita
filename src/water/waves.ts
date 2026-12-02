import { shoreX } from '../world/layout';
import { smoothstep } from '../core/random';

export interface WaveComponent { amplitude: number; wavelength: number; angle: number; phase: number }
/** Expected height variance of the original four-wave baseline, in square metres. */
export const BASELINE_WAVE_VARIANCE = (.145 ** 2 + .071 ** 2 + .038 ** 2 + .018 ** 2) / 2;
// Irregular wavelengths/directions spread the energy instead of creating the
// obvious global beat lattice seen in the first native V4 render. This remains
// a deterministic analytic spectrum, not an FFT or a measured sea-state model.
const irregularSpectrum = [
  [1.00, 22.71, -.52, 1.743], [.98, 18.37, -.13, 5.341], [.88, 16.13, .24, .429], [.82, 13.83, -.80, 3.778],
  [.74, 11.41, .68, 2.691], [.63, 9.73, -.36, 6.079], [.51, 8.17, .95, 4.283], [.44, 6.91, -1.07, .973],
  [.36, 5.87, .19, 5.876], [.29, 4.93, -.71, 2.049], [.23, 4.09, 1.23, 4.787], [.18, 3.43, -.02, .237],
  [.14, 2.89, -1.40, 3.467], [.11, 2.43, .41, 1.381], [.085, 2.03, -.93, 5.023], [.065, 1.71, 1.67, 2.917],
] as const;
const ONSHORE_ANGLE = Math.atan2(.38, -.92);
const amplitudeNormalization = Math.sqrt(BASELINE_WAVE_VARIANCE * 2 / irregularSpectrum.reduce((sum, wave) => sum + wave[0] ** 2, 0));
/** Metres, seconds, radians. The exact same array drives CPU and TSL evaluation. */
export const WAVE_COMPONENTS: readonly WaveComponent[] = Object.freeze(irregularSpectrum.map(([weight, wavelength, angle, phase]) =>
  Object.freeze({amplitude: weight * amplitudeNormalization, wavelength, angle: angle + ONSHORE_ANGLE, phase})));
/** RMS slope, not height, is the conserved energy for normal-only detail. */
export const BASELINE_MICRO_SLOPE_VARIANCE = [[.013, 1.11], [.0055, .69], [.0028, .37], [.0011, .19], [.0005, .091]]
  .reduce((sum, [amplitude, wavelength]) => sum + .5 * (amplitude * Math.PI * 2 / wavelength) ** 2, 0);
const microSpectrum = [
  [1, 1.193, -.54, 4.123], [.92, .997, .12, 1.067], [.85, .881, -.91, 5.649], [.77, .763, .47, .427],
  [.68, .652, -.15, 3.217], [.64, .561, .83, 2.759], [.58, .475, -1.23, .193], [.53, .397, .23, 4.871],
  [.47, .329, -.72, 2.347], [.43, .271, 1.11, 5.991], [.38, .217, -.33, 1.483], [.34, .173, .62, 3.831],
  [.29, .137, -1.57, .719], [.24, .109, .06, 4.543], [.20, .086, -.95, 2.021], [.16, .067, 1.39, 5.173],
] as const;
const microSlopeNormalization = Math.sqrt(BASELINE_MICRO_SLOPE_VARIANCE * 2 / microSpectrum.reduce((sum, wave) => sum + wave[0] ** 2, 0));
/** Irregular capillary/chop normal structure; deliberately not geometric displacement. */
export const MICRO_WAVES: readonly WaveComponent[] = Object.freeze(microSpectrum.map(([weight, wavelength, angle, phase]) =>
  Object.freeze({amplitude: weight * microSlopeNormalization * wavelength / (2 * Math.PI), wavelength, angle: angle + ONSHORE_ANGLE, phase})));

// Direction and frequency are fixed. Foam attachment points need only height.
const geometrySpectrum = WAVE_COMPONENTS.map(wave => {
  const k = Math.PI * 2 / wave.wavelength;
  return {...wave, kx: k * Math.cos(wave.angle), kz: k * Math.sin(wave.angle), omega: Math.sqrt(9.81 * k)};
});

export function waveWindScale(wind: number): number { return .35 + Math.max(0, Math.min(2, wind)) * .65; }

export function sampleWater(x: number, z: number, time: number, wind = 1) {
  const distance = x - shoreX(z);
  const shallow = smoothstep(0, 13, distance);
  const scale = waveWindScale(wind);
  const shoreDerivativeZ = 10 / 101 * Math.cos(z / 101) + 2.4 / 29 * Math.cos(z / 29);
  const q = Math.max(0, Math.min(1, distance / 13));
  const shallowDx = distance > 0 && distance < 13 ? 6 * q * (1 - q) / 13 : 0;
  let rawHeight = 0, rawX = 0, rawZ = 0;
  for (const wave of geometrySpectrum) {
    const phase = wave.kx * x + wave.kz * z - wave.omega * time + wave.phase;
    rawHeight += wave.amplitude * Math.sin(phase) * scale;
    const slope = wave.amplitude * Math.cos(phase) * scale;
    rawX += slope * wave.kx; rawZ += slope * wave.kz;
  }
  const slopeX = rawX * shallow + rawHeight * shallowDx;
  const slopeZ = rawZ * shallow - rawHeight * shallowDx * shoreDerivativeZ;
  const invLength = 1 / Math.hypot(slopeX, 1, slopeZ);
  return { height: rawHeight * shallow, slopeX, slopeZ, normal: [-slopeX * invLength, invLength, -slopeZ * invLength] as [number, number, number] };
}

export function sampleWaveHeight(x: number, z: number, time: number, wind = 1): number {
  let height = 0;
  for (const wave of geometrySpectrum) {
    height += wave.amplitude * Math.sin(wave.kx * x + wave.kz * z - wave.omega * time + wave.phase);
  }
  return height * waveWindScale(wind) * smoothstep(0, 13, x - shoreX(z));
}

/** A working launch accelerates down the long axis and eases around each turn.
 * t=42 retains the reviewed position and heading on the sandbank shoulder. */
export function boatPosition(time: number) {
  const phase = (time - 42) * .092;
  const forwardX = -.84, forwardZ = Math.sqrt(1 - forwardX * forwardX);
  const arc = Math.sin(phase) * 70, offset = (1 - Math.cos(phase)) * 25;
  const x = 115 + Math.cos(1.356) * 26 + forwardX * arc + forwardZ * offset;
  const z = 58 + Math.sin(1.356) * 77 + forwardZ * arc - forwardX * offset;
  const along = Math.cos(phase) * 70 * .092, lateral = Math.sin(phase) * 25 * .092;
  const vx = forwardX * along + forwardZ * lateral, vz = forwardZ * along - forwardX * lateral;
  const speed = Math.hypot(vx, vz);
  const turnRate = 70 * 25 * .092 ** 3 / (speed * speed);
  return { x, z, heading: Math.atan2(vx, vz), speed, turnRate };
}
