# Validation contract

This document separates build/function evidence, hardware performance and reference parity. Passing one does not establish the others. See `docs/BIOTA_AGENT_SPEC.md` for the full target.

## Current evidence boundary

- The managed build environment has no `/dev/dri` hardware adapter available. Hardware performance is **BLOCKED** until a recorded local hardware run.
- Agent visual review is provisional, and the rendered scene is currently **BELOW TARGET** in asset detail, environment richness and several view-specific defects. GTA VI reference parity has not been achieved. Formal acceptance remains **UNVERIFIED** until the view/weather suite and independent reviews meet the rubric.
- The original user-supplied reference PDF was recovered for private assessment. Its seven embedded frames are 1920 × 1080. The specification's original capture-size description is not a measurement of the embedded PDF images. Do not publish reference screenshots in this repository.
- Unit tests exercise deterministic placement, scene scale, invalid data detection, telemetry and fail-closed hardware acceptance. They do not prove image quality.
- Never present software-rendered captures as hardware performance evidence. The app and runner record the backend and adapter class.

Most development shader checks use 960 × 540 output and four fixed-time frames. Those frames can expose a rendering error or a large visual defect, but cannot establish high-resolution foliage coverage or temporal stability. The native 1920 × 1080 V0 capture with 16 settling frames is still an offline still; its source revision matters, and later art changes require another capture.

## Browser and renderer contract

`window.__BIOTA__` exposes `ready`, `setPreset`, `setWeather`, `setTime`, `freeze`, `getDiagnostics` and `resetTelemetry`. Definitions live in `src/tools/contracts.ts`.

`getDiagnostics()` includes actual backend, adapter identity, enabled features, limits, browser, Three.js revision, build commit and build-time `sourceDirty`, seed, camera/weather/time, output and internal dimensions, provenance/geometry findings, observed errors and raw telemetry. Unsupported GPU time and memory metrics are `null`.

`FrameTelemetry` measures frame intervals separately from CPU update/submit and optional real GPU timestamps. It preserves >100 ms stalls, overflow and invalid sample counters. It uses nearest-rank percentiles. Reset after warm-up, never filter slow frames to improve results.

The UI uses `recentSummary()` over at most 240 recent frames so a status refresh does not sort or copy an entire benchmark. That rolling result is labelled and cannot replace full evidence. `snapshot()` retains all raw samples; `snapshot(false)` omits the raw array but still computes complete retained-run quantiles and includes stalls.

`hardwareEligibility` fails closed for WebGL, missing adapters, unknown identity, fallback adapters, SwiftShader, llvmpipe, lavapipe, WARP and other software identifiers. A WebGPU class name or `isFallbackAdapter: false` alone cannot pass it.

### Pinned-release temporal contract

In the pinned r181 source, `NodeMaterial.setupPosition` applies instance transforms before `positionNode`; for identity batch parents the resulting positions provide a shared spatial wind basis. However, `VelocityNode` projects `positionPrevious` separately, and its default is the undeformed geometry position. Custom instancing and wind/waves must explicitly supply the prior transformed/deformed position. Merely enabling a velocity MRT and TRAA is insufficient. Audit the prior-time updates and inspect motion vectors/ghosting on V6; source inspection alone does not validate temporal image quality. Sources: [r181 VelocityNode](https://github.com/mrdoob/three.js/blob/r181/src/nodes/accessors/VelocityNode.js), [r181 InstanceNode](https://github.com/mrdoob/three.js/blob/r181/src/nodes/accessors/InstanceNode.js), [r181 NodeMaterial](https://github.com/mrdoob/three.js/blob/r181/src/materials/nodes/NodeMaterial.js).

## Local commands

```sh
npm ci
npm test
npm run build
npm run preview
```

Run a second terminal for the local evidence runner. Use an installed Chrome (`--channel=chrome`) or install Playwright Chromium once with `npx playwright install chromium`. The automated runner is for the user's local machine. Managed environment review follows its approved CUA workflow; do not launch this runner there.

```sh
# Fixed environmental time, native 1080p canvas stills; all presets at sunset.
npm run bench -- --mode=capture --channel=chrome

# One camera/weather performance baseline: 10 s warm-up, three 60 s measured runs.
npm run bench -- --mode=benchmark --preset=V3 --weather=sunset --channel=chrome

# Complete prescribed view/weather performance matrix.
npm run bench -- --mode=benchmark --matrix --channel=chrome

# Motion evidence is recorded separately from performance measurements.
npm run bench -- --mode=video --preset=V6 --weather=sunset --video-seconds=60 --channel=chrome
```

`--url=http://localhost:4173` is the default. Performance mode always opens the local browser; keep it foreground and visible. `--headed` also shows capture/video runs. Evidence goes to `bench/results/<source-commit>/<timestamp>/`; `--out=...` overrides this. JSON retains source commit and dirty state, diagnostics, failures and raw frame samples. CSV keeps unavailable metrics empty. Screenshot/video recording does not run inside performance samples.

Every measured repeat resets simulation time and its camera/route after warm-up, settles four fixed-time camera-cut frames, then clears telemetry and starts motion. This keeps the full V6 route inside each measurement instead of consuming its beginning during warm-up. Playwright's raw video starts when the page is created and also includes loading/warm-up; `motionStart` in its JSON marks the requested post-warm-up segment, which can be trimmed for presentation.

Default quality is `high`. `--quality=inspection` selects the explicitly cheaper inspection path and cannot pass the full-quality performance gate. `--diagnostic` disables optical effects for review. `--allow-software` permits software/unverified functional captures only; it never permits a performance pass. `--compat` explicitly selects the app's WebGL compatibility view, which also cannot pass the WebGPU gate. The runner never enables a software adapter or injects GPU browser flags.

Runs shorter than three repeats × 60 seconds, warm-up shorter than 10 seconds, resolution changes, inspection quality, uncommitted source, telemetry overflow or runtime errors cannot receive protocol acceptance. The script labels the full matrix separately from a single-case baseline. It rejects software hardware benchmarks before spending time on the runs. Capture and video mode can still save explicitly labelled functional evidence when requested.

The served bundle's embedded source-dirty flag must be exactly `false`, its full commit must match the measured checkout, and that checkout must also be clean. Reverting local edits after making a dirty build does not make that existing bundle eligible; rebuild and restart the production preview. Missing build flags and unknown Git state fail closed. A development server reports null because HMR can change modules after the initial config snapshot; use a production build for performance acceptance. Capture/video JSON retains this provenance decision even when saving a functional artifact from ineligible source.

## Native shader and image diagnostics

`bench/offscreen.ts` renders the same scene constructors and Three.js TSL pipeline through pinned `webgpu@0.6.2` (Dawn Node). It writes to native GPU textures and reads back a PNG. It does not launch a browser, emulate browser UI, or measure browser frame rate. The native API deliberately has no HTML canvas/image integration, so the harness decodes the exact checksum-verified JPEGs into RGBA `DataTexture`s and runs the original procedural Canvas2D texture drawing through pinned `@napi-rs/canvas@1.2.1`. See the [official Dawn Node documentation](https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/node/README.md) and [Node package limitations](https://github.com/dawn-gpu/node-webgpu#what-to-use-this-for).

This diagnostic always labels its output `SOFTWARE_DIAGNOSTIC`, hardware performance `BLOCKED`, real-time performance `null`, and reference parity `UNVERIFIED`. The default full-quality path retains SSGI, temporal resolve and three 2048-pixel shadow cascades. It requests the portable default device limits; exceeding a sampler limit is an error to fix, not a reason to raise limits silently.

```sh
# Uses an already installed native Vulkan driver; no browser is involved.
node --import tsx bench/offscreen.ts --preset=V3 --weather=sunset --quality=high --frames=4

# Optional process-scoped selection of an existing native Vulkan ICD.
BIOTA_VULKAN_ICD=/path/to/vk_icd.json node --import tsx bench/offscreen.ts --preset=V4 --weather=noon --frames=4

# Explicit lighting/composition experiment. Overrides are saved in diagnostics.
node --import tsx bench/offscreen.ts --preset=V3 --position=157,4.4,147 --target=80,2,110 --exposure=0.95

# Short offline motion diagnostic, with each actual rendered frame saved.
node --import tsx bench/offscreen.ts --preset=V0 --width=640 --height=360 --frames=12 --motion-step=0.0333333333 --save-frames

# Warm temporal history at fixed time before an offline 300-frame motion sequence.
node --import tsx bench/offscreen.ts --preset=V0 --width=640 --height=360 --warmup-frames=16 --frames=300 --motion-step=0.0333333333 --save-frames
```

The managed diagnostic used an existing standalone SwiftShader Vulkan library, byte-checked against the native SwiftShader archive in `@sparticuz/chromium@138.0.2`. No browser executable was used. Native library SHA-256: `fec5ccba6dffd503a71a13a65a53f150caea2f84d23d2f230eec146c541eda1d`; ICD SHA-256: `c9eef28b6b984fec220ef0abfecc40b502d46946706e47bfe97707027cb818bd`; source native archive SHA-256: `71af55ca8ad04fc2b43495f41591a40fd8468e4ce9a62b732c9296285cd7c06e`. These runtime binaries are not project assets and are not redistributed with the repo.

Each run saves `diagnostics.json`, a PNG if readback succeeds, and `scene-manifest.json`. Diagnostics include actual native adapter, feature list, dimensions, camera, environment time, exposure, errors, source hashes before/after the run, and any files added, changed or removed during the capture. Git commit and dirty state are recorded at both ends. `cleanSourceCommitEvidence` requires both clean states, an unchanged commit, a complete hash audit and no changed source paths; an incomplete audit cannot pass. The offline wall-clock duration is labelled separately and is never converted into target FPS. Four fixed-time settling frames exercise shader compilation and history buffers; they do not establish motion-vector accuracy, ghosting resistance, camera-cut resets or the required motion suite.

The harness checkpoints metadata with `status: INCOMPLETE` before environment compilation and each frame. If an external process termination prevents the final handler from running, that record preserves the last observed stage and completed frames; it is not a successful validation result. A termination code alone does not establish its cause.

`--motion-step` advances simulation time by that many seconds per rendered frame and updates the actual vehicle/boat camera rig; V6 advances along the same 60-second route as the app. `--save-frames` retains every readback with its exact simulation time and camera in `frameSequence`. Optional `--warmup-frames` first renders that many frames at fixed simulation time with normal previous-state updates; its requested/completed count is recorded separately and excluded from `frameSequence`. With the default zero warm-up, history starts fresh. These sequences can expose obvious history defects, but have no measured real-time cadence and still declare the full motion suite unpassed. A 300-frame sequence at 1/30-second steps covers 299/30 ≈9.97 seconds of simulation, regardless of offline render duration. `--sky-only` is an explicit inspection-only diagnostic that hides world systems and removes SSGI/TRAA to isolate the sky shader.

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
| V6 | 60 s continuous route: unplanned views, LOD transitions, temporal stability, environmental continuity. |

Clear noon, sunset and overcast apply to V0–V5; wet also applies to V0–V2 and V6. The stored matrix tests V6 in all four conditions as well. V0 uses the actual vehicle chase pose and V5 uses its cabin transform; fallback coordinates do not validate these views. V3 and V4 frame the boat at the fixed comparison time of 42 seconds. The V6 route retains aerial views in addition to ground and coastal angles.

## Visual scoring

Score proportions/composition, asset/material detail, lighting/indirect light, shadows/contact, vegetation/terrain, water/atmosphere and motion/temporal stability independently, 0–5. Target: each applicable dimension averages at least 4, no individual score below 3, no severe defect. Keep scores per view, reviewer and reason. Use at least three independent humans when available. Agent scores remain provisional.

Mask HUD and letterboxing in reference review. Do not compare unrelated scene pixels with SSIM or FLIP to claim parity. Those metrics may support aligned same-scene raster/path-trace diagnostics. Strong grading, bloom or vignette must not conceal incomplete lighting or geometry.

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
