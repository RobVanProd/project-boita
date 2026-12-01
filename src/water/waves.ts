import { shoreX } from '../world/layout';
import { smoothstep } from '../core/random';

export interface WaveComponent { amplitude: number; wavelength: number; angle: number; phase: number }
/** Metres, seconds, radians. Shared verbatim by the CPU sampler and TSL surface. */
export const WAVE_COMPONENTS: readonly WaveComponent[] = [
  { amplitude: .145, wavelength: 17.2, angle: -.48, phase: .12 },
  { amplitude: .071, wavelength: 7.1, angle: -.13, phase: 1.63 },
  { amplitude: .038, wavelength: 3.7, angle: .62, phase: 3.1 },
  { amplitude: .018, wavelength: 1.85, angle: -1.13, phase: 4.7 },
];
/** Sub-metre capillary/chop normal structure; deliberately not geometric displacement. */
export const MICRO_WAVES: readonly WaveComponent[] = [
  { amplitude: .013, wavelength: 1.11, angle: -.34, phase: .7 },
  { amplitude: .0055, wavelength: .69, angle: .57, phase: 2.2 },
  { amplitude: .0028, wavelength: .37, angle: -1.48, phase: 4.1 },
  { amplitude: .0011, wavelength: .19, angle: .31, phase: 1.3 },
  { amplitude: .0005, wavelength: .091, angle: 1.12, phase: 5.3 },
];

export function waveWindScale(wind: number): number { return .35 + Math.max(0, Math.min(2, wind)) * .65; }

export function sampleWater(x: number, z: number, time: number, wind = 1) {
  const distance = x - shoreX(z);
  const shallow = smoothstep(0, 13, distance);
  const scale = waveWindScale(wind);
  const shoreDerivativeZ = 10 / 101 * Math.cos(z / 101) + 2.4 / 29 * Math.cos(z / 29);
  const q = Math.max(0, Math.min(1, distance / 13));
  const shallowDx = distance > 0 && distance < 13 ? 6 * q * (1 - q) / 13 : 0;
  let rawHeight = 0, rawX = 0, rawZ = 0;
  for (const wave of WAVE_COMPONENTS) {
    const k = Math.PI * 2 / wave.wavelength;
    const dx = Math.cos(wave.angle), dz = Math.sin(wave.angle);
    const phase = k * (dx * x + dz * z) - Math.sqrt(9.81 * k) * time + wave.phase;
    rawHeight += wave.amplitude * Math.sin(phase) * scale;
    const slope = wave.amplitude * k * Math.cos(phase) * scale;
    rawX += slope * dx; rawZ += slope * dz;
  }
  const slopeX = rawX * shallow + rawHeight * shallowDx;
  const slopeZ = rawZ * shallow - rawHeight * shallowDx * shoreDerivativeZ;
  const invLength = 1 / Math.hypot(slopeX, 1, slopeZ);
  return { height: rawHeight * shallow, slopeX, slopeZ, normal: [-slopeX * invLength, invLength, -slopeZ * invLength] as [number, number, number] };
}

export function sampleWaveHeight(x: number, z: number, time: number, wind = 1): number {
  return sampleWater(x, z, time, wind).height;
}

/** Slow working launch follows an offshore loop, always clear of marina dock fingers. */
export function boatPosition(time: number) {
  const theta = time * .018 + .6;
  const x = 115 + Math.cos(theta) * 26;
  const z = 51 + Math.sin(theta) * 77;
  const vx = -Math.sin(theta) * 26 * .018;
  const vz = Math.cos(theta) * 77 * .018;
  return { x, z, heading: Math.atan2(vx, vz), speed: Math.hypot(vx, vz) };
}
