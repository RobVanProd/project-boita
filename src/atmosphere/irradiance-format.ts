/** Integral of cosine-weighted distant visibility and first diffuse hits for the
 * six signed ambient-cube axes. Coefficients are unitless transport fractions. */
export const PROBE_ORIGIN = [-136, -3, -211] as const;
export const PROBE_SPACING = [4, 2.5, 5] as const;
export const PROBE_COUNT = [47, 13, 87] as const;
export const PROBE_WEATHER = ['night', 'dusk', 'sunset', 'noon', 'overcast', 'wet'] as const;
export const TRANSFER_BYTES = 4 + 3 * PROBE_WEATHER.length;
export const PROBE_TEXELS = PROBE_COUNT[0] * PROBE_COUNT[1] * PROBE_COUNT[2] * 6;
export const TRANSFER_HEADER = 8;
// BIR2 appends one unit-interval sky-supported visibility per face/probe.
// Its first transfer block has the identical layout and interpretation as BIR1.
export const SKY_SUPPORT_WEIGHT = [0.5627511912202535,0.5650944553350677,1,0.010691054874137906,0.561409771719643,0.5592804933174902] as const;
export const skyHorizonWeight = (y:number) => {
  const t=Math.max(0,Math.min(1,(y+.18)/(.18-.012)));
  return t*t*(3-2*t);
};
export function transferHeader(version:1|2=1) {
  return Uint8Array.from([66,73,82,48+version,...PROBE_COUNT,TRANSFER_BYTES]);
}
export function readProbeTransfer(bytes:Uint8Array) {
  const version=bytes[3]===50?2:1;
  const end=TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES;
  if(bytes.length!==end+(version===2?PROBE_TEXELS:0)||transferHeader(version).some((n,i)=>bytes[i]!==n)) {
    throw Error('Invalid coastal irradiance transfer volume');
  }
  return bytes.subarray(TRANSFER_HEADER,end);
}
export function readSkyVisibility(bytes:Uint8Array) {
  return bytes[3]===50?bytes.subarray(TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES):undefined;
}
/** Signed axis order +X,-X,+Y,-Y,+Z,-Z; six banks stacked along texture Y. */
export function texelIndex(x:number,y:number,z:number,face:number) {
  return x + PROBE_COUNT[0] * (y + PROBE_COUNT[1] * (face + 6*z));
}
/** Square-root packing resolves small diffuse transport factors without half-float filtering. */
export const packTransfer = (unit:number) => Math.round(255*Math.sqrt(Math.max(0,Math.min(1,unit))));
export const unpackTransfer = (code:number) => (code/255)**2;
