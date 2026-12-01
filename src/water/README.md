# Coastal water implementation

The ocean has sixteen irregular analytic geometric wave components and sixteen normal-only micro-wave components. The geometric amplitudes preserve the original four-wave baseline's expected height variance (RMS 0.11797 m at wind 1). The new micro spectrum preserves the original five-component RMS slope of 0.07968468 while spreading it across irregular directions and wavelengths. `waves.ts` is the source of component amplitudes, wavelengths, directions and phases. The CPU sampler includes derivatives of shoreline attenuation; the shader uses the same geometric parameters. Micro-wave normals intentionally do not move the boat or alter mesh displacement. Pixel-footprint filtering transfers unresolved slope variance into surface roughness instead of drawing aliased wave normals.

The plane is authored in world metres with identity transforms. Its analytic normal is in world space and converts to view space via `cameraViewMatrix`. Moving, rotating or scaling the whole water group would invalidate the shoreline/sampler contract and is unsupported.

## Optical model

`CoastalWaterMaterial` retains physical GGX sun highlights and the parent scene's PMREM reflection environment. Refraction uses neutral source colour and applies Beer–Lambert extinction once, with estimated coefficients `[0.19,0.074,0.043] m^-1`. The optical path converts the vertical depth to travel distance along the refracted ray. Depth follows the same shore profile and `SANDBANK` parameters as `world/layout.ts`, plus current wave height.

The custom transmission backdrop reconstructs opaque world positions from depth and rejects above-water or out-of-viewport taps. Four LOD0 texel-centre samples implement bilinear filtering with per-tap validity; the stock roughness mip lookup would mix above-water boat colours into neighbouring water. Invalid shifted taps fall back to validated current-pixel opaque colour. If no underwater source exists in the framebuffer, there is no transmitted geometry contribution. Reflection and water-column scattering remain. This is a screen-space approximation: it does not trace a full curved bathymetric intersection or recover offscreen submerged geometry, and it currently tests sample height against the local surface height with a 4 cm tolerance. Rough refraction uses resolved wave normals without a separate microfacet blur kernel.

An additional homogeneous single-scattering approximation uses scattering/extinction ratios `[0.035,0.12,0.075]`, shared shadowed direct/sky irradiance, optical path and a dielectric Fresnel factor. Incident irradiance is held constant along the water column; no phase-function integration, underwater shadow march, caustics or multiple scattering is implemented. Coefficients are tunable estimates, not field measurements. There is no spectral FFT, planar reflection or arbitrary offscreen object reflection.

## Motion and history

The launch path is continuous in absolute time. Hull heave/pitch/roll samples the same gravity waves as surface displacement. The path follows the sandbank's shoulder. The test requires one metre below the nominal keel under a conservative wave-displacement envelope; it does not prove full hull collision clearance after pitch and roll. Wake ribbons sample past positions of the boat in world coordinates, then spread, drift and decay with age. They do not reset on camera cuts or attach rigidly to the current boat transform. The model is a kinematic approximation rather than a fluid solver. This is a slow launch, so its wake is smaller than a fast reference vessel's.

Foam breakup remains an analytic UV sine mask and can read as regular dotted streaks in inspection mode. Its density has not been inflated to imitate the larger wake of a much faster reference boat. There is no persistent simulated foam particle field or wave-breaking fluid model.

Wave nodes explicitly assign prior displaced positions from prior time/wind. CPU foam ribbons retain a `previousPosition` vertex attribute. The boat's rigid transform uses Three's normal prior-matrix path. Update once per rendered frame. Reset the parent's temporal accumulation on camera cuts or deliberate time jumps. No simulation advance is hidden behind a fixed frame delta.

The matched V4 software A/B (`bench/results/native-v4-depth-mix-corrected/` and `native-v4-micro-spectrum/`) shows the depth correction removing the refracted boat duplicate and the broadened micro spectrum reducing the regular glint lattice. A 480 × 270 one-frame inspection smoke also ran with 4× MSAA without shader/geometry errors. These are bounded functional and still-image checks, not hardware performance or reference parity evidence.

Visual and hardware validation remain required; TypeScript/source inspection and short software sequences cannot establish moving-camera stability, complete camera-cut behaviour, all sea states or real-time runtime performance.
