# Coastal vegetation implementation

The main plant set and generated bark/leaf textures are original deterministic code: long/short coastal palms, live oak, sea grape, wax myrtle, short grass and dune grass. Four near-road/lot trees use the independently licensed CC0 [Island Tree 02](https://polyhaven.com/a/island_tree_02) by Rob Tuytel and Rico Cilliers. All instances share geometry and use physical metres.

The licensed tree retains its actual isolated bounds, approximately 4.057 × 3.405 × 4.074 m in X/Y/Z. Each static reduced mesh has 95,000 triangles across trunk, branch and alpha-tested leaf materials. The original UV transformations, normal maps and roughness channels are preserved. Four trees occupy the ordinary road verge and lot boundary, with three shared material batches. Provenance, source hashes and reproducible derivation are recorded under `public/assets/vegetation/island_tree_02/`. The name `LOD2` identifies this derived static mesh; it does not imply an implemented runtime LOD system.

## Wind and temporal contract

The generated shader order differs from the apparent JavaScript order in pinned Three.js r181.2 `NodeMaterial.setupPosition`. Its `POSITION` sub-build executes our deformation before the instance transform. The callback therefore receives prototype-local coordinates. The phase uses those local X/Z coordinates; `bend` remains the original mesh's root-relative weight. Roots stay fixed, but the wind direction and amplitude rotate and scale with each plant instance. The plants share time and wind strength; a common spatial wind field remains unimplemented.

Every update retains prior time and wind. `staticInstancePreviousPosition` explicitly transforms the old deformed local point into the instanced mesh's local frame. The generated shader applies the fixed instance matrix once to the current position and once to the previous position. This is necessary because stock r181.2 `InstancedMeshNode` only transforms `positionLocal`. Instance matrices are static here. Animating placement would require a separate prior-instance buffer; whole-mesh motion uses Three's previous model matrix.

Call `update` once per rendered frame and preserve absolute simulation time. Reset the parent temporal history on camera cuts and discontinuous time scrubs. The native motion regression reads the actual production pipeline's half-float velocity attachment: frozen transformed instances must report zero; known whole-mesh and wind displacement must retain the correct nonzero motion, including its sign. Run `BIOTA_VULKAN_ICD=/path/to/icd.json node --import tsx bench/vegetation-motion.ts`; raw JSON and generated WGSL are written under `bench/results/vegetation-motion/`. These small software checks establish the prior-position contract, not scene-wide temporal quality or hardware speed.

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

Runtime projected-error LOD, hysteresis/transition blending and octahedral impostors are not implemented. Matched 1920 × 1080 V0 captures after 16 settling frames show that the static-instance previous-position fix replaces the large sky-colored holes in palm crowns with coherent fronds, restores continuous broadleaf clusters and makes roadside grass coverage clearer; see the [recovery report](../../docs/RECOVERY_2026-12-01.md). Fine pinnae still produce comb-like or speckled outer edges at distance, repeated palm shapes remain apparent, and broadleaf crowns retain coarse, angular clusters. Grass coverage is also concentrated in an abrupt strip beside the curb with sparse ground beyond it. The optional folded-pinna experiment remains disabled: these stills do not establish a benefit that justifies doubling its leaf triangle count. A few detailed near trees do not resolve the rest of the biome's distance quality.

Geometry counts are exported under `group.userData.statistics`; they are not hardware performance measurements. Generated textures contain no baked lighting. Short software diagnostics and fixed-time temporal settling do not establish moving-camera foliage stability, camera-cut behaviour or the full weather/performance gates.
