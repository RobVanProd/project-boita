/** Estimated homogeneous inlet-water coefficients, per metre. */
export const WATER_EXTINCTION_PER_METRE = [.19, .074, .043] as const;
export const WATER_SCATTERING_ALBEDO = [.045, .18, .175] as const;
export const WATER_IOR = 1.333;
// Across a lossless refracting boundary, radiance divided by n² is invariant.
// Diffuse light originating below the surface emerges into air's wider cone.
export const WATER_TO_AIR_RADIANCE = 1 / WATER_IOR ** 2;
const normalReflectance = ((WATER_IOR - 1) / (WATER_IOR + 1)) ** 2;
// Cosine-weighted hemispherical integral of Schlick's surface transmission.
export const DOWNWELLING_SURFACE_TRANSMITTANCE = (1 - normalReflectance) * 20 / 21;

// Mean underwater secant for cosine-weighted hemispherical illumination in air.
// Under Snell's law mu_w = sqrt(1 - (1 - mu_air²) / n²); integrate 2 mu_air / mu_w.
export const DOWNWELLING_PATH_PER_DEPTH = 2 / (1 + Math.sqrt(1 - 1 / WATER_IOR ** 2));

export function waterColumnOptics(pathMetres: number, depthMetres = 0) {
  const distance = Math.max(0, pathMetres);
  const incoming = DOWNWELLING_PATH_PER_DEPTH * Math.max(0, Math.min(distance, depthMetres));
  const transmittance = WATER_EXTINCTION_PER_METRE.map(k => Math.exp(-k * distance));
  const bottomTransmittance = WATER_EXTINCTION_PER_METRE.map(k => Math.exp(-k * (distance + incoming)));
  const fraction = distance > 0 ? distance / (distance + incoming) : 1;
  const scatterWeight = bottomTransmittance.map((t, i) => (1 - t) * WATER_SCATTERING_ALBEDO[i] * fraction);
  return {transmittance, bottomTransmittance, scatterWeight};
}
