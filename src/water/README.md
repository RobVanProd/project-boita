# Coastal water implementation

The ocean has four analytic geometric wave components and five normal-only micro-wave components. `waves.ts` is the source of component amplitudes, wavelengths, directions and phases. The CPU sampler includes derivatives of shoreline attenuation; the shader uses the same geometric parameters. Micro-wave normals intentionally do not move the boat or alter mesh displacement.

The plane is authored in world metres with identity transforms. Its analytic normal is in world space and converts to view space via `cameraViewMatrix`. Moving, rotating or scaling the whole water group would invalidate the shoreline/sampler contract and is unsupported.

## Optical model

The physical node material combines depth-varying absorption/scattering colour, physical framebuffer transmission, dielectric reflection and a PMREM environment supplied by the parent scene. RGB absorption estimates are not calibrated water measurements. The thickness estimate follows the analytic seabed slope and clamps to 14m; the terrain producer must use the same shore profile. Screen-space refraction can still leak around foreground silhouettes and offscreen geometry. There is no spectral FFT, planar reflection, or arbitrary offscreen object reflection.

## Motion and history

The launch path is continuous in absolute time. Hull heave/pitch/roll samples the same gravity waves as surface displacement. Wake ribbons sample past positions of the boat in world coordinates, then spread, drift and decay with age. They do not reset on camera cuts or attach rigidly to the current boat transform. The model is a kinematic approximation rather than a fluid solver.

Wave nodes explicitly assign prior displaced positions from prior time/wind. CPU foam ribbons retain a `previousPosition` vertex attribute. The boat's rigid transform uses Three's normal prior-matrix path. Update once per rendered frame. Reset the parent's temporal accumulation on camera cuts or deliberate time jumps. No simulation advance is hidden behind a fixed frame delta.

Visual and hardware validation remain required; TypeScript/source inspection cannot establish optical quality or runtime performance.
