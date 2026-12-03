# Validation contract

This document separates build/function evidence, hardware performance and reference parity. Passing one does not establish the others. See `docs/BIOTA_AGENT_SPEC.md` for the full target.

## Current evidence boundary

- A Windows desktop with an AMD Radeon RX 7800 XT runs the interactive renderer through Chrome WebGPU. Raw development diagnostics are kept under `bench/results/living-coast/`. Formal acceptance requires the complete clean-build protocol below.
- Agent visual review is provisional, and the rendered scene is currently **BELOW TARGET** in asset detail, environment richness and several view-specific defects. GTA VI reference parity has not been achieved. Formal acceptance remains **UNVERIFIED** until the view/weather suite and independent reviews meet the rubric.
- The seven frames embedded in the original reference PDF measure 1920 × 1080. The Windows review additionally uses ten private 3840 × 2160 source images. The specification's original capture-size description is not a measurement of the embedded PDF images. Do not publish reference screenshots in this repository.
- Unit tests exercise deterministic placement, scene scale, invalid data detection, telemetry and fail-closed hardware acceptance. They do not prove image quality.
- Never present software-rendered captures as hardware performance evidence. The app and runner record the backend and adapter class.

Earlier development shader checks used 960 × 540 output and four fixed-time frames. Those frames can expose a rendering error or a large visual defect, but cannot establish high-resolution foliage coverage or temporal stability. Likewise, a native 1920 × 1080 capture with 16 settling frames remains an offline still. The browser still-capture default is now 64 frozen animation callbacks, and native diagnostics can retain sparse checkpoints through frame 65. Neither setting establishes convergence: compare the saved images and exact source/settings, then validate motion separately.

## Browser and renderer contract

`window.__BIOTA__` exposes `ready`, `setPreset`, `setWeather`, `setTime`, `freeze`, `getDiagnostics` and `resetTelemetry`. Definitions live in `src/tools/contracts.ts`.

`getDiagnostics()` includes actual backend, adapter identity, enabled features, limits, browser, Three.js revision, build commit and build-time `sourceDirty`, seed, camera/weather/time, output and internal dimensions, provenance/geometry findings, observed errors and raw telemetry. Unsupported GPU time and memory metrics are `null`.

Startup waits for GPU work and validation/internal/out-of-memory scopes around the environment capture, compilation and first complete frame. Three r181 consumes some pipeline errors internally while resolving compilation; its supported console hook therefore contributes error-level messages to the same failure state. A rendering failure is sticky and cannot be overwritten by a later startup or weather continuation. `npm run bench:startup` exercises this with a deliberate invalid shader through native Dawn. Warnings and unknown adapter identity do not fail otherwise valid rendering.

Per-frame draw calls are `renderer.info.render.drawCalls`; render-pass invocations are `frameCalls`. The old native `renderInfo.calls` field was a lifetime render invocation count, not a draw count. Historic evidence is left unchanged and must be read with that distinction.

`FrameTelemetry` measures frame intervals separately from CPU update/submit and optional real GPU timestamps. It preserves >100 ms stalls, overflow and invalid sample counters. It uses nearest-rank percentiles. Reset after warm-up, never filter slow frames to improve results.

The UI uses `recentSummary()` over at most 240 recent frames so a status refresh does not sort or copy an entire benchmark. That rolling result is labelled and cannot replace full evidence. `snapshot()` retains all raw samples; `snapshot(false)` omits the raw array but still computes complete retained-run quantiles and includes stalls.

The ordinary device download uses `recentSnapshot()` (240 raw frames maximum) and `exportSceneManifest(scene,{includeInstances:false})`, rather than serializing the roughly 69 MB instance manifest on a phone. Its `reportKind` is `compact-device-diagnostics`; it is not a full performance evidence bundle. Browser benchmark `getDiagnostics()` still exports complete retained samples.

Browser startup selects `mobile` only for a compact touch/coarse-pointer viewport (minimum dimension ≤820 CSS px) without a valid explicit quality query. The selection is made once, labeled in the interface and exported with its reason. Rotation does not silently change quality. `quality=high`, `inspection` and `mobile` always override that default. Mobile uses the same authored scene with post-process FXAA, single-sample water depth and one 1024² shadow cascade reaching 160 m; high/inspection retain three 2048² cascades reaching 360 m. Only high uses screen GI, velocity MRT, TRAA and optional bloom. Profile changes reload the scene to rebuild all shadow/material state. The benchmark always supplies explicit `quality=high` by default, so its target and gates are unchanged.

`hardwareEligibility` fails closed for WebGL, missing adapters, unknown identity, fallback adapters, SwiftShader, llvmpipe, lavapipe, WARP and other software identifiers. A WebGPU class name or `isFallbackAdapter: false` alone cannot pass it.

Local Chrome on Windows exposed two browser startup failures. A single-output precompile could be reused for the full-quality pass with three color attachments. The first submitted frame now compiles the actual pass inside the startup error scopes. The inspection/mobile depth copy requires a single-sample source and destination, so both profiles use FXAA after scene rendering.

The pinned renderer assigns the original caster's alpha cutoff to a shared shadow material. Crossing zero increments its version and causes repeated shader key checks across the cascade. Each cascade now retains a separate alpha-tested override while Three continues to supply its shadow nodes and uniforms.

### Pinned-release temporal contract

JavaScript setup order is not sufficient evidence of generated shader order. Although pinned Three.js 0.181.2's `NodeMaterial.setupPosition()` lists instancing before `positionNode`, captured vertex WGSL evaluates the custom `POSITION` sub-build first, then applies the instance matrix to `positionLocal`. Stock `positionPrevious` starts at the raw geometry position and does not receive that instance transform. BIOTA's former wind node therefore compared different coordinate frames, allowing stationary instanced plants to report false velocity and sample unrelated temporal history. The runnable `npm run bench:motion` regression retains the failing baseline, corrected cases, signed velocity-MRT readbacks and generated WGSL.

`src/renderer/instance-motion.ts` now explicitly applies the fixed instance matrix to the previous deformed point exactly once. Vegetation, licensed tree batches and terrain rocks use that helper. It follows the pinned renderer's uniform-buffer path for small batches and interleaved-attribute path above 1,000 instances; whole-mesh movement still uses Three's previous model matrix. This contract covers **fixed instance matrices only**. Animated per-instance transforms would require a separate prior-instance buffer. Wind samples a common world-space field at the planted coordinates. The native motion probe runs the production wind graph on separate rotated batches and on more than 1,000 instances. Rising and falling wind checks read signed velocity from the scene MRT. On Windows the native motion probes use D3D12 by default. An explicit Vulkan ICD selects Vulkan.

Water and foam use ordinary meshes. Their custom previous positions come from the previous wave time/wind or an explicit previous-position attribute. `npm run bench:water-motion` checks those production position-node graphs in small native probes, including zero motion at frozen time and a known vertex displacement. Camera jitter must also remain intact during the main scene pass: `src/renderer/shadow-camera.ts` binds cascaded shadows to a private camera derived from the main lens and pose rather than rebuilding the jittered main projection. Unit tests and small velocity probes verify these specific contracts; the V6 route, ghosting/disocclusion inspection and full weather matrix remain separate acceptance work.

The relevant installed source paths are `node_modules/three/src/materials/nodes/NodeMaterial.js`, `node_modules/three/src/nodes/core/SubBuildNode.js`, `node_modules/three/src/nodes/accessors/InstanceNode.js`, `node_modules/three/src/nodes/accessors/Position.js` and `node_modules/three/src/nodes/accessors/VelocityNode.js`. Upstream reading links: [NodeMaterial](https://github.com/mrdoob/three.js/blob/r181/src/materials/nodes/NodeMaterial.js), [SubBuildNode](https://github.com/mrdoob/three.js/blob/r181/src/nodes/core/SubBuildNode.js), [InstanceNode](https://github.com/mrdoob/three.js/blob/r181/src/nodes/accessors/InstanceNode.js), [Position](https://github.com/mrdoob/three.js/blob/r181/src/nodes/accessors/Position.js) and [VelocityNode](https://github.com/mrdoob/three.js/blob/r181/src/nodes/accessors/VelocityNode.js). The installed pinned package and captured WGSL govern implementation behavior.

## Checking a public checkout

The GitHub workflow installs the locked Node dependencies, runs the TypeScript test suite and Python atlas regression, and builds the street and both lab entry points. The Python regression uses NumPy and Pillow. The [roadside study](ROADSIDE_STUDY.md) includes the native captures, GPU measurements and Cycles comparison from the capture workstation.

For a hardware smoke test of the bundled assets, use a clean checkout, build the three entries as described in the [README](../README.md), then open the street, `/lab/?labContext=cutaway&labView=pickup`, and `/lab-oak-optics/?oak=scans-backlit&labView=canopy` on loopback. The public station uses the original work pickup. With a native WebGPU adapter, check that each entry draws, cutaway controls respond, and the photographed crown appears in the canopy view.

## Local commands

```sh
npm ci
npm test
npm run build
npm run preview
```

Run a second terminal for the local evidence runner. Use an installed Chrome (`--channel=chrome`) or install Playwright Chromium once with `npx playwright install chromium`. The automated runner is for the user's local machine. Managed environment review follows its approved CUA workflow; do not launch this runner there.

```sh
# Fixed environmental time, native 1080p stills; default 64 frozen callbacks.
npm run bench -- --mode=capture --channel=chrome

# One camera/weather performance baseline: 10 s warm-up, three 60 s measured runs.
npm run bench -- --mode=benchmark --preset=V3 --weather=sunset --channel=chrome

# Complete prescribed view/weather performance matrix.
npm run bench -- --mode=benchmark --matrix --channel=chrome

# Motion evidence is recorded separately from performance measurements.
npm run bench -- --mode=video --preset=V6 --weather=sunset --video-seconds=60 --channel=chrome
```

`--url=http://localhost:4173` is the default. Performance mode always opens the local browser; keep it foreground and visible. `--headed` also shows capture/video runs. Evidence goes to `bench/results/<source-commit>/<timestamp>/`; `--out=...` overrides this. JSON retains source commit and dirty state, diagnostics, failures and raw frame samples. CSV keeps unavailable metrics empty. Screenshot/video recording does not run inside performance samples.

Each case resets simulation time and its camera/route after warm-up. Capture mode then waits for **64** frozen animation callbacks by default; video and benchmark modes retain **four**. `--settle-frames=N` overrides either default, and the requested count/method are recorded with `convergenceMeasured: false`. These are settling settings, not measured convergence results. Every measured benchmark repeat clears telemetry only after settling, then starts motion. This keeps the full V6 route inside each measurement instead of consuming its beginning during warm-up. Playwright's raw video starts when the page is created and also includes loading/warm-up; `motionStart` in its JSON marks the requested post-warm-up segment, which can be trimmed for presentation.

Default quality is `high`. `--quality=inspection` selects the explicitly cheaper inspection path and cannot pass the full-quality performance gate. `--diagnostic` disables optical effects for review. `--allow-software` permits software/unverified functional captures only; it never permits a performance pass. `--compat` explicitly selects the app's WebGL compatibility view, which also cannot pass the WebGPU gate. The runner never enables a software adapter or injects GPU browser flags.

Runs shorter than three repeats × 60 seconds, warm-up shorter than 10 seconds, resolution changes, inspection quality, uncommitted source, telemetry overflow or runtime errors cannot receive protocol acceptance. The script labels the full matrix separately from a single-case baseline. It rejects software hardware benchmarks before spending time on the runs. Capture and video mode can still save explicitly labelled functional evidence when requested.

The served bundle's embedded source-dirty flag must be exactly `false`, its full commit must match the measured checkout, and that checkout must also be clean. Reverting local edits after making a dirty build does not make that existing bundle eligible; rebuild and restart the production preview. Missing build flags and unknown Git state fail closed. A development server reports null because HMR can change modules after the initial config snapshot; use a production build for performance acceptance. Capture/video JSON retains this provenance decision even when saving a functional artifact from ineligible source.

## Native shader and image diagnostics

`bench/offscreen.ts` renders the same scene constructors and Three.js TSL pipeline through pinned `webgpu@0.6.2` (Dawn Node). It writes to native GPU textures and reads back a PNG. It does not launch a browser, emulate browser UI, or measure browser frame rate. The native API deliberately has no HTML canvas/image integration, so the harness decodes the exact checksum-verified JPEGs into RGBA `DataTexture`s and runs the original procedural Canvas2D texture drawing through pinned `@napi-rs/canvas@1.2.1`. See the [official Dawn Node documentation](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/node/README.md) and [Node package limitations](https://github.com/dawn-gpu/node-webgpu#what-to-use-this-for).

The diagnostic records adapter identity. Software adapters receive `SOFTWARE_DIAGNOSTIC`; other adapters receive `NATIVE_GPU_CORRECTNESS_DIAGNOSTIC`. All native runs record real-time performance as `null` and leave hardware performance and reference parity unverified. The default full-quality path retains SSGI, temporal resolve and three 2048-pixel shadow cascades. It requests the portable default device limits; exceeding a sampler limit is an error to fix, not a reason to raise limits silently.

```sh
# Uses the native D3D12 driver on Windows, or Vulkan on other platforms.
node --import tsx bench/offscreen.ts --preset=V3 --weather=sunset --quality=high --frames=4

# Optional process-scoped selection of an existing native Vulkan ICD.
BIOTA_VULKAN_ICD=/path/to/vk_icd.json node --import tsx bench/offscreen.ts --preset=V4 --weather=noon --frames=4

# Native 1080p fixed-time history diagnostic with sparse saved checkpoints.
# Frame selections are one-based, excluding any warm-up frames.
npm run bench:offscreen -- --preset=V0 --weather=sunset --time=42 --quality=high --diagnostic --width=1920 --height=1080 --frames=65 --save-at=1,16,32,63,64,65

# Small instanced-motion regression through the actual high-quality pipeline.
npm run bench:motion

# Small signed-motion and foam-coverage check using the production water surface.
npm run bench:water-motion

# Explicit lighting/composition experiment. Overrides are saved in diagnostics.
node --import tsx bench/offscreen.ts --preset=V3 --position=157,4.4,147 --target=80,2,110 --exposure=0.95

# Short offline motion diagnostic, with each actual rendered frame saved.
node --import tsx bench/offscreen.ts --preset=V0 --width=640 --height=360 --frames=12 --motion-step=0.0333333333 --save-frames

# Warm temporal history at fixed time before an offline 300-frame motion sequence.
node --import tsx bench/offscreen.ts --preset=V0 --width=640 --height=360 --warmup-frames=16 --frames=300 --motion-step=0.0333333333 --save-frames
```

The two motion regressions also accept the process-scoped `BIOTA_VULKAN_ICD` selection and `--out=...`. `bench:motion` runs at 64 × 64 and saves `motion-regression.json` plus generated shaders under `bench/results/vegetation-motion/`. It reads signed half-float motion vectors from the high-quality scene MRT, testing frozen wind, shared materials on different batches, the large-batch attribute path and known positive/negative deformation or whole-mesh displacement. `bench:water-motion` uses production wave positions and surface foam coverage on small 32 × 32 plain meshes and saves `result.json` plus vertex WGSL under `bench/results/custom-motion-audit/`. It preserves negative velocities by offsetting them before float color output, then undoing that offset at readback. Both record source identity and numeric measurements. They diagnose particular transform/deformation paths; neither establishes full-scene temporal quality, convergence, hardware performance or reference parity.

The managed diagnostic used an existing standalone SwiftShader Vulkan library, byte-checked against the native SwiftShader archive in `@sparticuz/chromium@138.0.2`. No browser executable was used. Native library SHA-256: `fec5ccba6dffd503a71a13a65a53f150caea2f84d23d2f230eec146c541eda1d`; ICD SHA-256: `c9eef28b6b984fec220ef0abfecc40b502d46946706e47bfe97707027cb818bd`; source native archive SHA-256: `71af55ca8ad04fc2b43495f41591a40fd8468e4ce9a62b732c9296285cd7c06e`. These runtime binaries are not project assets and are not redistributed with the repo.

Each offscreen scene run saves `diagnostics.json`, a PNG if readback succeeds, and `scene-manifest.json`. Diagnostics include actual native adapter, feature list, dimensions, camera, environment time, exposure, errors, source hashes before/after the run, and any files added, changed or removed during the capture. Git commit and dirty state are recorded at both ends. `cleanSourceCommitEvidence` requires both clean states, an unchanged commit, a complete hash audit and no changed source paths; an incomplete audit cannot pass. The offline wall-clock duration is labelled separately and is never converted into target FPS. Four fixed-time settling frames exercise shader compilation and history buffers; they do not establish motion-vector accuracy, ghosting resistance, camera-cut resets or the required motion suite.

The harness checkpoints metadata with `status: INCOMPLETE` before environment compilation and each frame. If an external process termination prevents the final handler from running, that record preserves the last observed stage and completed frames; it is not a successful validation result. A termination code alone does not establish its cause.

`--motion-step` advances simulation time by that many seconds per rendered frame and updates the actual vehicle/boat camera rig; V6 advances along the same 60-second route as the app. `--save-frames` retains every readback with its exact simulation time and camera in `frameSequence`. `--save-at=1,16,32,63,64,65` instead selects those one-based rendered frames after warm-up; PNG filenames retain the zero-based index, so selection 1 writes `frame-0000.png`. Every frame still renders, and the final named PNG is read from the actual final frame even if the sparse selection omitted it. Optional `--warmup-frames` first renders that many frames at fixed simulation time with normal previous-state updates; its requested/completed count is recorded separately and excluded from `frameSequence`. With the default zero warm-up, history starts fresh. Sparse fixed-time checkpoints support a comparison of startup history and adjacent late frames, but do not themselves certify convergence. Motion sequences have no measured real-time cadence and still declare the full motion suite unpassed. A 300-frame sequence at 1/30-second steps covers 299/30 ≈9.97 seconds of simulation, regardless of offline render duration. `--sky-only` is an explicit inspection-only diagnostic that hides world systems and removes SSGI/TRAA to isolate the sky shader.

Fixed-time captures set cloud time before rebuilding the sky reflection environment. That avoids capturing the initial reflection map at time zero while displaying a different frozen sky. The current environment map is refreshed on weather changes, not continuously as clouds move; animated reflection/sky consistency remains a limitation to assess separately.

Native vehicle and tree preparation use the same glTF parsers and normalization as the app. They check retained files against `public/assets/vehicles/carconcept/asset-manifest.json` and `public/assets/vegetation/island_tree_02/asset-manifest.json`, supply local buffer bytes and decoded texture pixels, and refuse a failed asset load. Manifests retain source hashes, licenses, attribution and derived texture/geometry operations. The car manifest also identifies excluded trademark-bearing maps; the tree records its `.45` leaf alpha cutoff.

`exportSceneManifest()` records deterministic construction paths, names, parents, world transforms, world bounds, shared material IDs, geometry counts and individual instance transforms/bounds. Its bounds cover authored geometry before shader deformation. Absent LOD error measures and collision proxies remain null or explicitly unsupported; material records do not pretend to serialize complete TSL graphs. Null object asset IDs mean that object-to-provenance linkage remains undeclared, even when aggregate asset provenance exists.

## Reference views

| View | Content and failure checks |
|---|---|
| V0 | Golden-hour road: lane alignment, car scale, tire grounding, long shadows, reflection direction. |
| V1 | Overhead road/lot: wear distribution, roof seams, plant exclusions, nonuniform canopy. |
| V2 | Eye-level road: curb height/bevel, material separation, foliage transmission, shadow contact. |
| V3 | Near-water horizon with boat and coast: layered waves, sky/water match, distant shore haze, coherent silhouettes. |
| V4 | Shallows: depth/absorption, seabed, waterline, foam persistence, boat buoyancy. |
| V5 | Cabin: true vehicle camera, readable shade, glass/paint/vinyl/fabric distinction, driver contact. |
| V7 | Front windshield and driver, including forward seat placement, skin lighting and glass readability. |
| V6 | 60 s continuous route: unplanned views, LOD transitions, temporal stability, environmental continuity. |

Clear noon, sunset and overcast apply to V0–V5; wet also applies to V0–V2 and V6. The stored matrix tests V6 in all four conditions as well. V0 uses the actual vehicle chase pose and V5 uses its cabin transform; fallback coordinates do not validate these views. V3 and V4 frame the boat at the fixed comparison time of 42 seconds. The V6 route retains aerial views in addition to ground and coastal angles.

## Visual scoring

Score proportions/composition, asset/material detail, lighting/indirect light, shadows/contact, vegetation/terrain, water/atmosphere and motion/temporal stability independently, 0–5. Target: each applicable dimension averages at least 4, no individual score below 3, no severe defect. Keep scores per view, reviewer and reason. Use at least three independent humans when available. Agent scores remain provisional.

Mask HUD and letterboxing in reference review. Do not compare unrelated scene pixels with SSIM or FLIP to claim parity. Those metrics may support aligned same-scene raster/path-trace diagnostics. Strong grading, bloom or vignette must not conceal incomplete lighting or geometry.

## Sky bearing during camera motion

With the production preview running, capture thirteen 960 × 540 high-quality WebGPU frames from V2 at noon. The fixture advances the simulation clock by 60 seconds with the camera fixed, translates the camera, then records ten yaw steps with their actual display-camera matrices.

```sh
node bench/sky-bearing.mjs --url=http://localhost:4173 --out=bench/results/sky-current
python bench/sky-bearing.py --candidate bench/results/sky-current --out bench/results/sky-bearing.json
```

The CPU analysis uses optional Python packages NumPy, SciPy and Pillow. Add `--baseline bench/results/sky-before` to compare two captures over identical camera rays. The JSON records every fitted offset, motion and pass condition. A candidate passes with at least 1,000 textured sky rays visible in every image, a translation of at least 4 m and a yaw sweep of at least 10°. The stationary and translated offsets must each stay within 0.20 px. Across the yaw samples the median must stay within 0.12 px and the maximum within 0.25 px. Video presentation cadence is assessed separately from these geometric measurements.

The roadside canopy and power lines can leave too few clearly visible cloud features in the original window. The full-width mode uses the upper third of the image with the same thresholds. Thin conductors antialiased against bright cloud can pass a color-based sky mask. Project the authored opaque conductor material into all thirteen saved poses to exclude finite foreground. For a before/after comparison, export both source shelves and verify identical geometry hashes before supplying one shared mask.

```powershell
node --import tsx bench/sky-occluders.mjs . bench/results/sky-current/geometry
$mesh='bench/results/sky-current/geometry/foreground.json'
python bench/sky-bearing.py --candidate bench/results/sky-current --baseline bench/results/sky-before --full-width --foreground $mesh --out bench/results/sky-bearing-geometry.json
python bench/sky-bearing.py --candidate bench/results/sky-current --baseline bench/results/sky-before --full-width --foreground $mesh --cubic --out bench/results/sky-bearing-cubic.json
python bench/sky-bearing-calibration.py --candidate bench/results/sky-current --baseline bench/results/sky-before --foreground $mesh --out bench/results/sky-bearing-calibration.json
```

The independent cubic estimator and the original bilinear estimator can both be checked against known subpixel displacements using the calibration command. Retain the original color-mask results, the common-ray count, the projected spatial span and the complete per-pose measurements.

## Automatic gates

1. Build and unit tests pass from pinned dependencies.
2. No missing assets, invalid geometry, nonfinite input values, uncaught errors or device loss.
3. Native 1920 × 1080 output **and internal resolution**; fixed comparative quality settings.
4. Identified hardware WebGPU; complete warm captures with p95 ≤33.3 ms and p99 ≤50 ms for the initial 30 FPS target.
5. Preserve every warm frame >100 ms with time and investigate the cause. Unsupported per-pass GPU timings are unavailable, not zero.
6. Visual inspection finds no floating objects, detached shadows, water leaks, gross seams, foliage shimmer, ghost trails or exposure pumping.
7. Provenance covers every imported asset and source. The current manifest interface does not by itself prove bounds, collision proxies, LOD error or compression coverage; audit those separately when implemented.

## Primary API sources

- [Three.js WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html): automatic WebGL fallback means backend inspection is mandatory.
- [Three.js Renderer](https://threejs.org/docs/pages/Renderer.html): async initialization, material precompilation, pixel sizing and readback. Check the pinned r181 source for actual available methods; current online docs can be newer.
- [WebGPU adapter information](https://developer.mozilla.org/en-US/docs/Web/API/GPUAdapter/info): adapter identity can be exposed in secure contexts.
- [WebGPU uncaptured errors](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/uncapturederror_event): record unhandled validation/memory/internal errors in addition to explicit error scopes.
