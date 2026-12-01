# PROJECT BIOTA
## Engineering specification: high-fidelity real-time coastal rendering

**Revision:** 1.0 · 01 December 2026

**Status:** Research and implementation brief; no renderer or performance claim is validated yet.

**Authority:** Principal investigator (project owner).

**Audience:** Autonomous engineering agent, graphics programmer, technical artist and independent reviewer.

**Mission.** Build an original Three.js/WebGPU rendering engine and compact coastal environment that meets or exceeds the supplied GTA VI screenshots in graphical fidelity and perceptual realism. The goal is the quality of the image and its behavior in motion, not Rockstar's game content, map size, narrative, NPC count, economic simulation or feature breadth.

> Evaluation image: R0 — sunset driving reference, supplied screenshot. Supplied reference pixels are kept outside the distributed source tree.

**R0 — Golden-hour driving.** Long coherent shadows, warm sunlight, cool ambient fill, distance haze, road-scale detail, reflective paint and plausible camera optics. Use this as the primary lighting and scale reference; do not reproduce its map or assets.

### Non-negotiable priorities
- Visual quality first: build a small, complete, convincing scene before expanding its area.
- Real-time, interactive rendering is required; offline rendering is a reference and debugging tool only.
- Original or independently licensed assets, materials and implementation. No Rockstar game files, source code, extracted assets or shader binaries in the project.
- A compact island is the eventual showcase, not a simulation or content-volume target. Environmental motion is required only where it makes the visible world credible.
- Deliver reproducible comparisons, including ordinary views, moving cameras and difficult lighting. Do not claim parity from a single selected frame.

<!-- page -->
# 01 / Visual target: roads and settlement

The seven supplied screenshots form the initial reference set R0–R6. Analyze their visible qualities; do not infer exact engine internals from pixels. The reference PDF embeds all seven; filenames identify the original 3840 × 2160 captures. Some are letterboxed. Keep letterboxing and HUD out of evaluation masks; do not imitate them as a fidelity technique.

> Evaluation image: R1 — overhead road and vegetation. Supplied reference pixels are kept outside the distributed source tree.

**R1 — Road from above.** The road has credible width, shoulder wear, vegetation density changes, worn footpaths and nonuniform canopy coverage. The roof has material seams, stains and small debris. At this height, ground-plane detail and natural placement matter more than individual blades.

> Evaluation image: R2 — roadside traffic and vegetation. Supplied reference pixels are kept outside the distributed source tree.

**R2 — Ground-level roadside.** Scale is established by the curb, tree braces, cars, trailers, power poles and wires. Grass, leaf litter, weathering and shadow contact are subtle. Objects have distinct material responses and sit firmly on the ground. The road is full without feeling randomly cluttered.

### Acceptance focus
- The same road, curb, trees and objects must look coherent from eye level and overhead. Do not build camera-specific scenery.
- Road markings follow real lane geometry; wheel tracks, repairs and dirt remain aligned with use and runoff.
- Foliage distribution follows species, soil and proximity to structures; use original real-world-inspired props with plausible purpose and scale.
- Show tree shadows, visible leaf translucency, vehicle grounding and continuous material edges without exaggerated contrast or procedural repetition.

<!-- page -->
# 02 / Visual target: coast and water

> Evaluation image: R3 — boat on coastal water with distant skyline. Supplied reference pixels are kept outside the distributed source tree.

**R3 — Coastal horizon.** Multiple wave scales, changing reflection angle, wave shadows, haze, believable shoreline density and a coherent sky-to-water transition create depth. Boats and birds supply size cues. Distant details soften through atmospheric optics, not an arbitrary fog wall.

> Evaluation image: R4 — aerial boat, foam and seabed. Supplied reference pixels are kept outside the distributed source tree.

**R4 — Shallow water.** Depth-dependent absorption and scattering reveal the seabed in the shallows. Surface roughness and refraction vary across waves. The wake has a localized origin, spreads and decays behind the vessel; it does not move rigidly with the boat.

### Acceptance focus
- Use the same water surface and wave field for the boat's movement, visible waves, wake and shoreline response.
- The water must survive elevated, near-horizontal and close shore views. No mirrored-sky-only ocean, endless tiled normal pattern or uniform cyan color.
- Test calm, coastal chop and a change in wind. Validate waterline intersection, terrain occlusion, transparency and boat contact.
- At sunset, preserve water highlights and reflection direction without clipping or excessively uniform bloom.

<!-- page -->
# 03 / Visual target: material and scale

> Evaluation image: R5 — overhead roadside lot with worn asphalt. Supplied reference pixels are kept outside the distributed source tree.

**R5 — Everyday roadside lot.** Cracking, potholes, patch repairs, gravel, dirt, parked objects and small debris reveal material history. Tree shadows vary across surfaces. Different objects occupy credible spaces rather than appearing evenly distributed.

> Evaluation image: R6 — vehicle cabin and driver. Supplied reference pixels are kept outside the distributed source tree.

**R6 — Close-up vehicle interior.** Skin, hair, cloth, glass, metal, vinyl and painted surfaces have different roughness, specular response and fine geometry. Exposure reconciles shaded cabin surfaces with a bright exterior. Hands meet the steering wheel and the interior has real thickness and scale.

### Acceptance focus
- Model physical features such as curb bevels, wheel arches, panel gaps, roof seams and door frames; normal maps cannot replace silhouette geometry.
- Use cabin-to-exterior contrast as a difficult lighting test. A minimal original driver or mannequin is sufficient for the material/pose test; a full character system is not required.
- Use natural wear only where plausible. No universal noise, repeated cracks, plastic-looking materials or gratuitous post effects.

<!-- page -->
# 04 / Scope, physical scale and scene contract

## P0: Build a reference slice, not a game

Create a 250–350 m coastal road segment connected to a small parking/service lot, a waterfront or marina and a vegetated slope. Suggested surrounding terrain: roughly 0.5 × 0.5 km, with optional distant landforms. The slice must be physically explorable with a free camera and a minimal driving route. Once it passes quality gates, extend to a compact 1–3 km-wide island only if needed to show coherent vistas. These are proposed limits, not a mandate to fill a map.

| Element | Initial dimensional constraint |
|---|---|
| Coordinate system | 1 unit = 1 m; Y-up; consistent origin and asset transforms. |
| Road | 3.0–3.7 m traffic lanes; credible shoulders and curves; 1.5–2.5 m sidewalk where appropriate. |
| Vehicles | Typical sedan 4.5–5.0 m long; compare wheelbase, tire width and cabin height with source references. |
| Buildings / utility | Doors ~2 m; poles ~9–15 m; supports, wires, signs and drainage obey actual placement. |
| Camera | Pedestrian eye height ~1.65 m; natural perspective; explicit vertical FOV, near/far and exposure. |
| Vegetation | Species-specific mature scale, leaf density and branching; no uniform random rescaling. |

## Content budget and realism rules

Use a few high-quality original or licensed buildings, vehicles, road modules, 5–8 plant species/variants, ground cover, utility objects and a small boat. Treat these counts as starting limits. Favor one believable model over ten weak ones. Include both broad forms and real millimeter-to-meter surface structure.

Placement must follow semantics: roads connect destinations; poles carry wires; trees avoid pavement; soil appears at grass edges; runoff follows terrain; wear follows movement. Use curated seed-based scattering with slope, moisture, distance and exclusion masks. Add small organic variation, not random clutter. Visible traffic, birds, leaves, water and moving shadows are sufficient to make the slice feel alive. Do not implement an economy, narrative, crowds or full ecological simulation.

## Required interfaces

- Scene manifest: stable IDs, asset version, world transform, material ID, bounds, LOD error, collision proxy, license/provenance and placement seed.
- Shared environment: simulation time, sun direction and intensity, atmospheric composition, cloud coverage, wind field, rain rate, wetness and water state.
- Camera presets: position, orientation, lens/FOV, exposure mode, near/far, seed and capture timestamp.
- Authoring tools: imported glTF/GLB with consistent scale; texture color-space checks; validation for UVs, normals, tangents, bounds, missing assets and unsupported materials.

<!-- page -->
# 05 / Engine architecture

## Required technology stack

Use TypeScript, Vite, a pinned version of Three.js, `three/webgpu` WebGPURenderer and TSL for material graphs and compute. Test a real WebGPU adapter; avoid silent WebGL fallback in the high-fidelity benchmark. Use WebGPU feature/limit detection and record adapter, driver, browser and enabled features. Native WebGPU access behind a narrow renderer abstraction is allowed where Three.js does not expose a needed operation. Do not assume mesh shaders, hardware ray tracing, bindless access, native multi-draw or optional timestamp queries are available.

| Layer | Responsibilities |
|---|---|
| Asset pipeline | Original/licensed GLB, compressed textures (KTX2 where supported), mipmaps, mesh optimization, LODs, baked impostor atlases, asset audit. |
| Scene database | Spatial cells, instanced data, static mesh batches, material IDs, bounds, transform history, resource lifetime. |
| Visibility | Frustum cull, projected-error LOD, optional conservative Hi-Z occlusion, draw grouping, instance compaction. |
| Geometry / shading | PBR opaque and alpha-tested geometry, depth, motion vectors and required normal/material outputs. Use forward+ or hybrid/deferred only after profiling. |
| Lighting | Directional sun, atmospheric sky irradiance, cascaded shadows, contact shadows, local probes, indirect light and reflections. |
| Environment | Terrain, foliage transmission and wind, water, atmosphere, clouds, wetness, particles. |
| Image pipeline | Linear HDR, physically grounded exposure, temporal AA, optional upscaling, tone map, subtle optical effects, output transform. |
| Tools / evidence | Deterministic captures, GPU timing, frame logs, debug views, path playback, tests and regression reports. |

## Frame ordering and contracts

1. Update shared environment and animation; preserve previous transforms, deformations and camera matrices.
2. Stream/residency update; cull visible geometry and choose LODs. Render depth or visibility data as needed; generate a conservative hierarchical depth buffer (Hi-Z) when enabled.
3. Build sun-shadow data and local reflection/irradiance updates within measured budgets. Render opaque and alpha-tested materials in linear HDR.
4. Evaluate indirect/reflection effects and water with valid depth/normal inputs. Composite atmosphere and transparent effects in the proper depth order; apply aerial perspective exactly once along each visible path.
5. Resolve temporal history with motion vectors, disocclusion and reset logic. Apply exposure, tone mapping and output conversion exactly once. Capture evidence and pass timings.

The pass graph is a starting design, not a fixed mandate. Confirm supported Three.js render targets, storage buffers and indirect draws with a feature spike before building abstractions. Use simple instancing first; add GPU-driven geometry only after the measured bottleneck warrants it.

<!-- page -->
# 06 / Lighting, atmosphere and image formation

## L1 — One source of environmental light

Use a physical sky model with consistent sun direction, spectral/color response, sky irradiance, aerial perspective and reflection environment. Study Hillaire [S4] and Rockstar's RDR2 atmospheric presentation [S1]. Cloud cover must affect ground lighting and reflected sky, not simply draw behind a separately lit world. Use common distance and density parameters for fog and sky.

## L2 — Shadows and indirect lighting

- Stabilized cascaded shadow maps, slope/normal bias tuned against acne and detached shadows; spatially appropriate filtering and cascade blends. Near contact shadows for small details; no shadow gaps or persistent temporal crawling.
- Use sky irradiance and localized baked or streamed irradiance/reflection probes for baseline indirect light. Add screen-space GI/reflections with confidence-weighted fallback if performance and stability allow. Screen-space effects alone are insufficient for hidden surfaces or off-screen reflections.
- Prioritize correct under-canopy, under-vehicle and under-bridge lighting. Preserve plausible bounced color and local occlusion without multiplying ambient occlusion excessively. Study Take-Two's public ambient/ground-bounce patent family [S2, S3] as background, not an implementation mandate.
- Bake references offline with a physically based path tracer on the exact original scene. Compare diffuse light transport, contact shadows and reflection against the rasterized result with matched camera, light and exposure. No offline frames in the interactive output.

## L3 — Material and camera response

Use a consistent metallic-roughness PBR convention with energy-aware GGX specular, dielectric Fresnel, normal/tangent correctness, measured-looking albedo and roughness ranges, and calibrated exposure. Add foliage transmission, layered automotive paint, glass transmission and skin shading only when the material warrants them. Avoid baking light into albedo. Decode color textures to linear; data textures remain linear. Tone map once and record all settings.

| Test condition | Required visible response |
|---|---|
| Clear noon | Credible sky fill, short shadows, legible material separation. |
| Low sun | Warm direct light, cooler indirect light, long shadows and atmospheric depth. |
| Overcast | Softer shadows, reduced direct illumination and reflected cloud sky. |
| Wet road | Darker wet asphalt, varying roughness, localized water reflections and puddles tied to depressions. |
| Cabin contrast | Bright exterior and readable shaded materials with plausible adaptation; no glowing cabin or crushed detail. |

Do not use bloom, lens flare, motion blur, chromatic aberration, film grain or heavy grading as substitutes for lighting. Disable these in diagnostic captures; restore restrained camera effects for presentation. Document the limits of screen-space effects and fallback behavior.

<!-- page -->
# 07 / Geometry, vegetation and octahedral impostors

## G1 — Geometric detail where it matters

Start with mesh LODs, batching and instancing, a continuous terrain hierarchy with skirts or stitched edges, and physically scaled detail materials. Reserve geometry for silhouettes and close-up features. Use texture arrays/atlases only if measured benefits justify complexity. Grass and leaf geometry must respond to lighting and wind, with stable alpha coverage; avoid excessive blended overdraw.

## G2 — Directional, relightable vegetation impostors

An octahedral impostor captures a mesh from many directions, maps the camera direction to atlas coordinates and blends neighboring views. Use this technique to preserve foliage silhouettes at distance. [S6, S7] are research starting points; the supplied images do not prove Rockstar uses this exact algorithm.

| Representation | Initial test range (not a fixed rule) |
|---|---|
| Detailed mesh | Near: 0–30 m. Branches, leaves, bark, contact and shadow detail. |
| Reduced mesh | Mid: 30–120 m. Simplified geometry preserving silhouette and leaf volume. |
| Directional impostor | Far: ~120–600 m. Blended directions, lighting and depth. |
| Canopy proxy | Very far: ~600 m+ only if visible in the compact scene. |

Select LOD using projected geometric error, not distance alone. For vertical resolution H, vertical FOV θ, world-space error ε and depth z, a small-angle approximation is: e_px ≈ ε H / (2 z tan(θ/2)). Begin at a ~1-pixel target and tune against temporal error and silhouette loss. Add hysteresis or temporal dithered transitions; validate shadow LOD separately.

### Atlas engineering requirements
- Capture albedo/opacity, normal and depth; add roughness and transmission as needed. Store normal space and depth encoding in metadata. Prefer neutral material capture over lighting baked into color.
- Bake a hemisphere for upright vegetation where valid; use full sphere if needed. Include near-vertical views, padded mip levels and correct alpha-coverage behavior. Sweep atlas resolution and direction count against memory and quality.
- Blend neighboring views, reconstruct depth/parallax where feasible and transform normals into the correct world orientation. Relight against the same sun and sky as the mesh. Wind must be plausible across the transition.
- Test all azimuths, elevations, close/far transitions, low sun, wind, alpha flicker, depth intersections and shadow consistency. Log atlas size, residency, GPU cost and failure cases. Impostors are not accepted if they flatten under aerial views.

## G3 — Optional scale optimization

If ordinary LODs fail profiling, investigate mesh clusters, projected-error hierarchy, GPU instance compaction and conservative Hi-Z culling [S7, S8]. Prevent false occlusion on camera cuts and disocclusion; use hysteresis and capacity/overflow counters. Do not pursue million-object demonstrations for their own sake.

<!-- page -->
# 08 / Water, terrain detail and environmental motion

## W1 — Coastal water optics and surface geometry

Start with a multiscale analytic wave model; evaluate spectral FFT waves if the simpler model fails R3/R4. Use view-dependent Fresnel reflection, normal variation, depth-based absorption/scattering, refraction, underwater terrain, specular sun glint and credible wave geometry. Beer–Lambert transmittance is T(d) = exp(−σa d), with channel-specific absorption coefficients and path length d. Include a scattering contribution rather than equating transmittance with final water color.

Depth and wave elevation must agree between shading, boat motion and visible contact. Use local foam sources at wakes, breaking waves and shallows, then advect and decay foam over time. Reflections require an off-screen fallback (sky/probes or selected planar reflections). Validate from sea level and directly overhead; avoid seams, repeating wave tiles, erroneous shoreline refraction and water leaking through land. Evaluate SeedOcean and Poseidon [S10, S11] as independent candidates; do not import without a license and integration audit.

## E1 — Ground material transitions

Use terrain layers driven by slope, height, wetness, erosion and authored masks. Blend road shoulders with dirt and thinning vegetation. Add low-frequency variation plus high-frequency detail; use decoupled world-scale UVs to avoid obvious tile repetition. Asphalt should have aggregate, seams, cracks, repairs and uneven wear, with geometry or depth detail where visible. Use decals for local wear; manage z-fighting, clipping, ordering and excessive overdraw.

## E2 — Visible life (not a full ecosystem simulation)

| Element | Minimum believable behavior |
|---|---|
| Trees and grasses | Shared spatial wind field; species-dependent sway, secondary leaf motion, stable roots and motion vectors. |
| Vehicles | Lane-following movement; wheel rotation and steering linked to velocity; contact, shadows and brake lights. |
| Boat | Buoyancy-like heave/pitch/roll, consistent displacement, wake generation and decay. |
| Birds and particles | Limited, locally plausible paths; no obviously repeated loops or persistent visual noise. |
| Weather | Time-consistent clouds, wind, rain and wetness; wet surfaces dry gradually. |
| Driver/cabin | Plausible pose and wheel contact; simple original animated rig or mannequin permitted. |

Do not implement a population, predator-prey system, economy, complex AI or universal structural physics. These are outside the fidelity goal. For movement, simulation must be continuous over camera cuts and off-screen intervals; never reset wind, wave phase or traffic to fit a screenshot.

<!-- page -->
# 09 / Visual verification and parity rubric

## Test design

Create six camera presets and one extra open-ended review route. Match the reference *kind* of framing, lighting and scale using our own geometry; pixel-wise comparison with unrelated Rockstar content is meaningless. Freeze scene seed, camera, time, FOV and render settings for regression captures. Keep equivalent still and moving views. The seven supplied frames are aesthetic targets, not ground truth for internal algorithms.

| ID | Reproducible benchmark |
|---|---|
| V0 | Golden-hour chase camera; road, cars, trees, long shadows (R0). |
| V1 | 50–100 m overhead road and lot; vegetation, wear, seams (R1/R5). |
| V2 | Pedestrian-height roadside traffic; foliage and contact shadows (R2). |
| V3 | Sea-level/low aerial coast; distant shore and horizon (R3). |
| V4 | High-angle shallow water; boat, wake, refraction and seabed (R4). |
| V5 | Cabin view with bright exterior; skin/fabric/glass/metal (R6). |
| V6 | Continuous 60 s ground-to-water-to-aerial route with unplanned camera angles. |

Run V0–V5 in clear noon, sunset and overcast; run V0–V2 and V6 in wet conditions as well. Record stills and 10–20 s motion clips per representative combination. Use a real-time capture at native output resolution. Capture a few aligned offline path-traced originals for diagnostic comparison.

## Score each dimension from 0–5

0 = broken/absent; 1 = obvious prototype; 2 = noticeably artificial; 3 = credible but below reference; 4 = comparable perceptual fidelity; 5 = visibly better than reference in this dimension. Score each applicable dimension independently: proportions/composition, asset/material detail, lighting/indirect light, shadows/contact, vegetation/terrain transitions, water/atmosphere, motion/temporal stability. Mark N/A only for genuinely absent systems; test each on at least one view.

**Proposed parity gate:** every applicable dimension averages ≥4 across its relevant views, no individual rating below 3, and no severe defect. Use at least three independent human reviewers when available; keep the original reference labels, scores and reasons. Agent self-review is provisional. A claim of exceeding the reference must identify the specific dimensions and views, include independent evidence, and must not generalize to the entire GTA VI game.

### Automatic gates and failure policy
- Zero missing assets, uncaught errors, device losses, invalid geometry or nonfinite shader values in the benchmark suite.
- LOD transition tests target ≤1 px projected error where measurable; inspect silhouette and motion clips. Compare same-scene frames and mask expected motion/disocclusions for temporal tests.
- No obvious floating objects, broken shadows, visible seams, aggressive exposure pumping, foliage shimmer, ghost trails, water/terrain leaks or repeating atlas patterns. Log defects and capture their reproduction coordinates.
- Same-scene raster-vs-path-trace diagnostics may use masked linear/HDR error, SSIM or FLIP; calibrate thresholds against reviewer judgments. Do not use these metrics to claim GTA VI parity across different content.

<!-- page -->
# 10 / Performance and reproducibility

## Initial performance objective

Target the owner's RX 7900 XTX-class desktop at native 1920 × 1080 output, with browser WebGPU enabled. Begin with a high-fidelity 30 FPS floor (p95 frame interval ≤33.3 ms) and a 60 FPS stretch goal (p95 ≤16.67 ms). If a feature fails the visual bar, optimize it rather than lowering quality silently. A 4K output mode is a later validation goal, not the starting gate. Record internal render resolution separately from output resolution, including every upscaling or dynamic-resolution setting.

| 60 FPS stretch allocation | GPU target (ms) |
|---|---:|
| Geometry and PBR | 4.00 |
| Shadows | 2.50 |
| Indirect light / reflections | 2.50 |
| Atmosphere / clouds | 1.50 |
| Water | 1.50 |
| Temporal resolve / post | 1.50 |
| GPU culling / LOD | 0.70 |
| Reserve | 2.47 |
| Total | 16.67 |

These are proposed budgets, not measured results; adjust based on real pass dependencies and profiling. GPU pass sums may differ from whole-frame timings due to overlap and overhead. CPU/streaming must also fit the frame schedule. A 24 GB card does not imply that WebGPU grants 24 GB of usable allocation; use bounded resource pools, eviction and residency reporting.

## Benchmark protocol

- Run a production build on a real hardware adapter. Record machine, OS, browser, driver, Three.js commit/version, adapter limits and output/internal resolution. Confirm the backend is WebGPU and not software rendering.
- Warm up shaders and assets for 10 s or until ready; run each fixed camera/route at least three times for ≥60 s. Record cold-start and streaming separately; do not exclude real traversal stutters from warm-run results.
- Record p50/p95/p99 frame intervals, FPS, CPU submit/update, GPU per-pass timing where supported, estimated resident bytes, draw/instance/triangle counts, asset loads, overflow counters and dropped frames. Report unsupported timing or memory data as unavailable, not zero. Target p99 ≤50 ms in 30 FPS mode; log each >100 ms warm-frame stall with cause.
- Freeze adaptive quality for comparative runs. Save raw JSON/CSV, settings, screenshots, clips and exact commit. Record a baseline and single-feature A/B before major changes.

The agent must never fabricate benchmarks or use software-rendered frames to demonstrate interactive hardware performance. If no real GPU is available, complete functional tests and mark the performance and parity gates BLOCKED pending hardware validation.

<!-- page -->
# 11 / Agent implementation plan and handoff contract

## Execution sequence

| Phase | Deliverable and exit gate |
|---|---|
| P0 — Foundation | Create independent repo, license register, pinned stack, real adapter smoke test, deterministic capture harness and original asset manifest. Save baseline render and report. |
| P1 — Reference scene | Correct-scale road/lot/cabin blockout; physically based materials, sky, sun, shadows and exposure. Pass geometry/scale review before adding detail. |
| P2 — Optical quality | Add indirect light, stable contact, reflections, cloud/fog coherence and temporal resolve. Compare matched offline references. Pass noontime and low-sun tests. |
| P3 — Vegetation | Add detailed biome placement, ground transitions, wind, mesh LOD and directional impostor prototype. Pass orbital and dolly sweeps; measure memory and cost. |
| P4 — Water and motion | Implement shoreline optics, foam/wake, traffic, wind, weather and limited cabin animation. Pass coastal and moving-camera gates. |
| P5 — Polish / validation | Integrate the full slice; run all camera and weather tests, blind quality review, profile, fix regressions. Expand island only if the slice passes. |

Parallelize bounded research and prototype spikes if agents are available: lighting/atmosphere, assets/scale/scene art, vegetation/LOD, water/motion, and independent test/red-team. Each specialist must provide runnable code, citations, evidence and integration notes. A single integration owner controls the pass graph and merged dependencies. No overlapping edits without explicit coordination.

## Required repository structure

`src/renderer/`, `src/world/`, `src/materials/`, `src/vegetation/`, `src/water/`, `src/atmosphere/`, `src/tools/`, `assets/`, `tests/`, `bench/`, `docs/`.

Maintain `AGENTS.md`, `README.md`, `docs/STATUS.md`, `docs/DECISIONS.md`, `docs/REFERENCES.md`, `docs/ASSET_LICENSES.md`, `bench/presets.json` and `bench/results/<commit>/`. Expose documented commands for install, development, build, test and benchmark/capture; wire them in package.json rather than writing fictional commands into the README. Each commit must build or clearly identify an experimental branch.

## Instructions to the lead agent

Start P0 immediately, then produce the smallest runnable original scene and evidence bundle. Keep the project owner informed with concise milestone reports: commit, current view captures, measurements, failures, decisions and next experiment. Resolve ordinary technical issues independently; escalate only scope changes, license concerns, major architecture reversals or hardware blockers. Do not claim completion until the quality and performance gates are independently checked. If a gate fails, preserve the failure evidence, identify the cause and propose a measurable next experiment. Deliver a reproducible local build, runnable controls, raw test results and a known-limitations register.

<!-- page -->
# 12 / Public research register and decision rules

Read the primary references before choosing implementations. The selected research papers, patent records and repository descriptions were checked during this document pass. The Three.js documentation and examples are implementation entry points; verify them against the pinned release. Patent records disclose possible methods, not evidence of GTA VI's exact runtime use. Repository claims are author-reported, not our results. Audit source and asset licenses separately, pin commits, and record adoption decisions. Seek legal review of potentially applicable patent claims before commercial use; independent implementation alone does not resolve patent rights.

| Ref | Source and purpose |
|---|---|
| S1 | Rockstar / Fabian Bauer, SIGGRAPH 2019, Creating the Atmospheric World of Red Dead Redemption 2 — integrated sky, fog, clouds and ambient lighting. https://advances.realtimerendering.com/s2019/ |
| S2 | Take-Two, US11534688B2 — enhanced graphics rendering; review ambient-access/lighting methods and claim scope. https://patents.google.com/patent/US11534688B2/en |
| S3 | Take-Two, US12263404B2 — related ground-bounce rendering patent; review claims independently. https://patents.google.com/patent/US12263404B2/en |
| S4 | Sébastien Hillaire (2020), A Scalable and Production Ready Sky and Atmosphere Rendering Technique. https://doi.org/10.1111/cgf.14050 |
| S5 | Take-Two, US11978162B2 — improved rendering of computer graphic models; review geometry/LOD background. https://patents.google.com/patent/US11978162B2/en |
| S6 | Octahedral Impostor Component — Three.js/TSL directional atlas prototype; listed MIT. https://github.com/ektogamat/octahedral-impostor-component |
| S7 | Nanite Forest — GPU cluster LOD, impostors, culling and test harness; listed MIT; reported timings are not our benchmark. https://github.com/VictorZakharov/threejs-nanites |
| S8 | WebGPU Landscape Rendering — terrain LOD, foliage culling and long-range shadows. https://github.com/vvanghelue/webgpu-landscape-rendering |
| S9 | Three.js World — integrated environment and regression workflow. https://github.com/imsarah/threejs-world |
| S10 | SeedOcean — WebGPU FFT ocean, foam, wake and buoyancy prototype; reported alpha status. https://github.com/reed-soul/SeedOcean |
| S11 | Poseidon — spectral ocean and coastal optics. https://github.com/owenyuwono/poseidon |
| S12 | GTA6-Asset-Info — unofficial format research; public notes only, no asset import. https://github.com/Geeknasty/GTA6-Asset-Info |
| S13 | RageForge — unofficial format/LOD research; documentation only for this project. https://github.com/nullbrik/RageForge |
| S14 | Three.js documentation and examples — consult pinned release API and verify WebGPU support. https://threejs.org/docs/ ; https://threejs.org/examples/ |

**Open issues:** Full Rockstar/Take-Two patent portfolio not audited. Exact GTA VI algorithms unknown. Candidate repositories have not been executed or integrated here. Final asset set, hardware access and reviewer panel remain unconfirmed. Scene dimensions, frame budgets, and acceptance scores are proposed engineering decisions to be validated, not owner-imposed fixed requirements.

**Definition of done:** A compact, original, playable-as-a-rendering-demo scene that earns comparable visual scores across the reference categories, holds up in motion and passes documented real-time hardware tests. No requirement to match GTA VI's game content or size.
