# Coastal vegetation implementation

All plant geometry and bark texture are original deterministic code. Instances share geometry and use physical metres. The plant set includes long/short coastal palms, live oak, sea grape, wax myrtle, short grass and dune grass.

## Wind and temporal contract

The pinned Three.js r181.2 `NodeMaterial.setupPosition` applies `instanceMatrix` before `positionNode`. Our batches have identity object/world transforms, so the position in that callback is in a common world-aligned frame. The phase uses its X/Z coordinates; the `bend` attribute remains the original mesh's root-relative weight. The shared displacement therefore keeps roots fixed and does not rotate wind with each instance.

Every update retains prior time and wind. The node explicitly assigns `positionPrevious` using the prior displacement on the already-instanced position. This is necessary because stock r181.2 `InstancedMeshNode` does not assign previous instance positions. Instance matrices are static here. If placement changes, the implementation will need prior instance matrices as well.

Call `update` once per rendered frame and preserve absolute simulation time. Reset the parent temporal history on camera cuts and discontinuous time scrubs. Do not transform the complete vegetation group without also changing the world-space wind contract.

## Thin-leaf light response

`ThinLeafMaterial` extends the physical lighting model with a Lambertian transmitted diffuse term. It uses incoming light after that light's shadow factor, the back-side cosine, Beer–Lambert absorption through a thin leaf, and a Fresnel/available-energy factor. It does not use emissive foliage or screen refraction.

RGB absorption coefficients `[7000,2600,10000] m^-1`, scattering fraction `0.34`, and thicknesses from `0.16–0.42 mm` are tunable estimates, not species measurements. The model intentionally has greater green transmission. It preserves normal physical surface reflection and specular shading. It currently models direct transmitted diffuse light only; canopy multiple scattering, transmitted shadows and rear-side indirect illumination remain unimplemented.

## Current limits

No projected-error LOD or octahedral impostor path has been validated. Geometry counts are exported under `group.userData.statistics`; they are not hardware performance measurements. No texture contains baked lighting. Visual comparison and moving-camera stability must still be measured.
