# Coastal vegetation implementation

The main plant set and generated bark/leaf textures are original deterministic code: long/short coastal palms, live oak, sea grape, wax myrtle, short grass and dune grass. Four near-road/lot trees use the independently licensed CC0 [Island Tree 02](https://polyhaven.com/a/island_tree_02) by Rob Tuytel and Rico Cilliers. All instances share geometry and use physical metres.

The licensed tree retains its actual isolated bounds, approximately 4.057 × 3.405 × 4.074 m in X/Y/Z. Each static reduced mesh has 95,000 triangles across trunk, branch and alpha-tested leaf materials. The original UV transformations, normal maps and roughness channels are preserved. Four trees occupy the ordinary road verge and lot boundary, with three shared material batches. Provenance, source hashes and reproducible derivation are recorded under `public/assets/vegetation/island_tree_02/`. The name `LOD2` identifies this derived static mesh; it does not imply an implemented runtime LOD system.

## Wind and temporal contract

The pinned Three.js r181.2 `NodeMaterial.setupPosition` applies `instanceMatrix` before `positionNode`. Our batches have identity object/world transforms, so the position in that callback is in a common world-aligned frame. The phase uses its X/Z coordinates; the `bend` attribute remains the original mesh's root-relative weight. The shared displacement therefore keeps roots fixed and does not rotate wind with each instance.

Every update retains prior time and wind. The node explicitly assigns `positionPrevious` using the prior displacement on the already-instanced position. This is necessary because stock r181.2 `InstancedMeshNode` does not assign previous instance positions. Instance matrices are static here. If placement changes, the implementation will need prior instance matrices as well.

Call `update` once per rendered frame and preserve absolute simulation time. Reset the parent temporal history on camera cuts and discontinuous time scrubs. Do not transform the complete vegetation group without also changing the world-space wind contract.

## Thin-leaf light response

`ThinLeafMaterial` extends the physical lighting model with a Lambertian transmitted diffuse term. It uses incoming light after that light's shadow factor, the back-side cosine, Beer–Lambert absorption through a thin leaf, and a Fresnel/available-energy factor. It does not use emissive foliage or screen refraction.

RGB absorption coefficients `[7000,2600,10000] m^-1`, scattering fraction `0.34`, and thicknesses from `0.16–0.42 mm` are tunable estimates, not species measurements. The model intentionally has greater green transmission. It preserves normal physical surface reflection and specular shading. It currently models direct transmitted diffuse light only; canopy multiple scattering, transmitted shadows and rear-side indirect illumination remain unimplemented.

## Alpha minification

The original 512 px leaf atlases use RGB edge dilation, linear-light albedo filtering and explicit coverage-adjusted alpha mips. The fitter measures the area passing the actual `0.28` cutout threshold under bilinear reconstruction, including byte quantization. It filters each level from unmodified source opacity rather than repeatedly amplifying corrected levels. This fixes both the measured mid-mip coverage inflation and the species-dependent zero/full terminal coverage failure. `tests/vegetation-alpha.test.ts` independently integrates visible area for the actual oak and sea grape atlases.

The chain stops at 2 × 2: a single hard-tested texel can only pass everywhere or nowhere and cannot encode the original ~28% projected coverage. Independent fractional-LOD sampling still finds up to 3.46 percentage points of area variation for oak and 2.17 for sea grape; see `bench/results/alpha-coverage/coverage.json`. This is not exact trilinear coverage preservation or a claim of stable subpixel foliage. Oblique anisotropic filtering and moving-camera shimmer still require rendered tests. Alpha-to-coverage does not solve this in the high pipeline, which uses temporal AA without MSAA.

The imported leaf RGBA map uses the same method at its authored cutoff of 0.45. Its source projected coverage is about 25.1%; the fitter reports a remaining ~1.9 percentage-point error at the terminal 2 × 2 level. The RGB padding preserves the source opacity, and mip albedo averages in linear light. Browser-decoded images and native diagnostic `DataTexture` images take the same filtering path.

## Ground-cover density and culling

There are 108,000 short-grass clumps and 14,000 dune-grass clumps. The sampler concentrates them along narrow road verges, the parking-lot boundary and coastal strips. Fine masks follow actual pavement, the curved lot, sidewalk, launch ramp and marina approach; the broad tree exclusion would incorrectly remove most of the verge. Roots follow terrain slope, and full blade widths remain 10–19 mm. Coverage comes from stem density rather than oversized leaves.

Grass instances occupy 34 separate 64 m spatial cells, with bounds expanded for the allowed wind deformation. With the four licensed trees prepared, the scene has 380 trees, 329 shrubs and 122,000 grass clumps, totalling 4,533,260 vegetation triangles before culling. Tree variants still use broad shared instance batches. The cell test verifies that an ordinary ground view rejects distant grass batches; it does not establish a GPU speedup.

## Current limits

Runtime projected-error LOD, hysteresis/transition blending and octahedral impostors are not implemented. The revised palms still show perforated, stippled silhouettes in the full-resolution 1920 × 1080 V0 capture after 16 settling frames (`bench/results/native-v0-graded-tuned-1080/`); the defect is not confined to the earlier low-resolution captures. Procedural broadleaf crowns also retain a patchy cutout appearance. A few detailed near trees do not resolve the rest of the biome's distance quality.

Geometry counts are exported under `group.userData.statistics`; they are not hardware performance measurements. Generated textures contain no baked lighting. Short software diagnostics and fixed-time temporal settling do not establish moving-camera foliage stability, camera-cut behaviour or the full weather/performance gates.
