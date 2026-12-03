# Coastal vegetation implementation

The main plant set and generated bark/leaf textures are original deterministic code: long/short coastal palms, live oak, sea grape, wax myrtle, saw palmetto, braced cabbage palm, grassland rosettes, short grass and dune grass. Four near-road/lot trees use the independently licensed CC0 [Island Tree 02](https://polyhaven.com/a/island_tree_02) by Rob Tuytel and Rico Cilliers. All instances share geometry and use physical metres.

The licensed tree retains its actual isolated bounds, approximately 4.057 × 3.405 × 4.074 m in X/Y/Z. Each static reduced mesh has 95,000 triangles across trunk, branch and alpha-tested leaf materials. The original UV transformations, normal maps and roughness channels are preserved. Four trees occupy the ordinary road verge and lot boundary, with three shared material batches. Provenance, source hashes and reproducible derivation are recorded under `public/assets/vegetation/island_tree_02/`. The name `LOD2` identifies this derived static mesh; it does not imply an implemented runtime LOD system.

## Wind and temporal contract

The pinned Three.js r181.2 position callback runs before the instance transform. The wind graph evaluates the rest vertex in world coordinates. Onshore gusts travel along X/Z (-0.92, +0.38). Two wave scales modulate loading and a finer component bends leaves. The shader projects horizontal displacement back onto the plant's rotated, scaled local axes. Root attachment comes from the original mesh's height-dependent bend weight.

Every update retains prior time and strength. For temporal reprojection the shader applies the fixed planting matrix to the previous deformed point. Three.js applies the instance transform to the current point. Plants with different yaw and slope alignment therefore share wind direction and pass the correct frame of reference to the velocity pass. Time scrubs and camera cuts use the parent pipeline's history reset. See [validation](../../docs/VALIDATION.md) for signed-velocity probes.

## Thin-leaf light response

`ThinLeafMaterial` extends the physical lighting model with a Lambertian transmitted diffuse term. It uses incoming light after that light's shadow factor, the back-side cosine, Beer–Lambert absorption through a thin leaf, and a Fresnel/available-energy factor. It does not use emissive foliage or screen refraction.

RGB absorption coefficients `[7000,2600,10000] m^-1`, scattering fraction `0.34`, and thicknesses from `0.16–0.42 mm` are tunable estimates, not species measurements. The model intentionally has greater green transmission. It preserves normal physical surface reflection and specular shading. It currently models direct transmitted diffuse light only; canopy multiple scattering, transmitted shadows and rear-side indirect illumination remain unimplemented.

## Alpha minification

The original 512 px leaf atlases use RGB edge dilation, linear-light albedo filtering and explicit coverage-adjusted alpha mips. The fitter measures the area passing the actual `0.28` cutout threshold under bilinear reconstruction, including byte quantization. It filters each level from unmodified source opacity rather than repeatedly amplifying corrected levels. This fixes both the measured mid-mip coverage inflation and the species-dependent zero/full terminal coverage failure. `tests/vegetation-alpha.test.ts` independently integrates visible area for the actual oak and sea grape atlases.

The chain stops at 2 × 2: a single hard-tested texel can only pass everywhere or nowhere and cannot encode the original ~28% projected coverage. Independent fractional-LOD sampling still finds up to 3.46 percentage points of area variation for oak and 2.17 for sea grape; see `bench/results/alpha-coverage/coverage.json`. This is not exact trilinear coverage preservation or a claim of stable subpixel foliage. Oblique anisotropic filtering and moving-camera shimmer still require rendered tests. Alpha-to-coverage does not solve this in the high pipeline, which uses temporal AA without MSAA.

The imported leaf RGBA map uses the same method at its authored cutoff of 0.45. Its source projected coverage is about 25.1%; the fitter reports a remaining ~1.9 percentage-point error at the terminal 2 × 2 level. The RGB padding preserves the source opacity, and mip albedo averages in linear light. Browser-decoded images and native diagnostic `DataTexture` images take the same filtering path.

## Ground-cover density and culling

There are 108,000 short-grass clumps and 14,000 dune-grass clumps. The sampler concentrates them along narrow road verges, the parking-lot boundary and coastal strips. Fine masks follow actual pavement, the curved lot, sidewalk, launch ramp and marina approach; the broad tree exclusion would incorrectly remove most of the verge. Roots follow terrain slope, and full blade widths remain 10–19 mm. Coverage comes from stem density rather than oversized leaves.

Grass uses independently culled 64 m cells. A draw retains every planted clump when individual blades exceed 0.55 pixels at the cell's frontmost depth. As their projected width falls to 0.065 pixels, the visible fraction decreases smoothly to 18 percent. The placement sequence is deterministic and spatially distributed, so moving the camera reveals clumps at their existing locations. The manifest retains every authored placement. Canopy batches occupy 256 m strips along the road for camera and sun-shadow culling.

## Photographic roadside grass

Grass Medium 02 by Rico Cilliers supplies five tufts in their original metre scale. Their alpha-masked albedo, normal and roughness maps preserve fine blades and dry tips. Leaf height controls wind bending. Clumps follow verge and yard margins, with a clear footpath and pavement. Forty-metre strips cull offscreen plants, and subpixel blade coverage thins smoothly at distance. [CC0 asset and derivation](../../public/assets/vegetation/grass_medium_02/ATTRIBUTION.md).

## Crown and understory

Coconut palms grow in small colonies of mixed ages. Production crowns use curved, pleated fronds with an original feathered opacity and albedo texture, coverage-corrected through mip levels. The pinna-by-pinna geometry remains available for the fold experiment. Low saw palmettos have stiff, divided fans and dead lower leaves. They grow with sea grape on coastal soil. Recently planted cabbage palms have radial timber braces, a collar and retained fibrous leaf bases. Low rosettes break up the grass. The worn footpath clears grass roots for 0.49 m on either side and compresses grass height in the adjoining half metre. Coastal oaks use asymmetrical branching and a broader age range.

Angular error and directional impostor transitions for individual tree meshes remain open. Fine silhouettes and wind-driven shadow movement still need inspection across views.

Geometry counts are exported under `group.userData.statistics`; they are not hardware performance measurements. Generated textures contain no baked lighting. Short software diagnostics and fixed-time temporal settling do not establish moving-camera foliage stability, camera-cut behaviour or the full weather/performance gates.
