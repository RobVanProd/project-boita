# Public-world transport comparison

Run from the repository root with two complete, frozen Vite production outputs. Each must have its own `assets` tree, including the material textures. The harness starts a loopback-only static server and reads the build directly. Chrome uses the hardware WebGPU backend at 1280 × 720, native scale and high quality.

```powershell
node bench/transport/world-review.mjs BASELINE OUTPUT_BEFORE stills
node bench/transport/world-review.mjs BASELINE OUTPUT_BEFORE timing
node bench/transport/world-review.mjs FINAL OUTPUT_AFTER paired
node bench/transport/world-review.mjs BASELINE OUTPUT_BEFORE motion sunset
node bench/transport/world-review.mjs FINAL OUTPUT_AFTER motion sunset
node bench/transport/world-review.mjs FINAL OUTPUT_NO_PROBE paired noon 'probe=off'
python bench/transport/world-compare.py OUTPUT_BEFORE OUTPUT_AFTER OUTPUT_REPORT OUTPUT_NO_PROBE
```

The shorter roadside recording starts four seconds into the same driving tour. The comparison aligns simulation clocks, preserves both original recordings and reports the application frame interval separately from the encoded video cadence. Run the commands from the project root.

```powershell
$env:BIOTA_MOTION_SEGMENT = 'road'
$env:BIOTA_REVIEW_WIDTH = '960'
$env:BIOTA_REVIEW_HEIGHT = '540'
node bench/transport/world-review.mjs BASELINE ROAD_BEFORE motion noon,sunset,overcast,wet
node bench/transport/world-review.mjs FINAL ROAD_AFTER motion noon,sunset,overcast,wet
python bench/transport/world-compare.py ROAD_BEFORE ROAD_AFTER ROAD_REPORT --road
```

The 1080p camera check exercises eight production views under six weather presets. Supply the served build's exact Vite JavaScript filename. It checks the build hash, resolution, renderer errors, frozen time and camera state, including asynchronous preparation of the moving tour. It also saves the settled camera views used with the ten supplied reference images.

```powershell
node bench/transport/camera-matrix.mjs http://127.0.0.1:4173 MATRIX_OUTPUT REFERENCE_CAMERAS index-EXACT_BUILD.js
```

The archived terrain uses eight separate photographic textures before lighting. Combining this shader with the newer probes exceeded the default 16 sampled-texture slots on the review device. For this archived control, pack the original normal RGB and roughness byte into two RGBA textures. The preparation script checks the exact source bundle hash and retains the source pixels, UVs and filtering. The component runner picks up the resulting control automatically.

```powershell
$study = 'bench/results/transport'
python bench/transport/prepare-legacy-surface-control.py "$study/archived-surfaces" "$study/archived-surfaces-packed"
node bench/transport/ablate.mjs $study "$study/shipping-build" "$study/ablations" old-surfaces
```

**Stills.** V2 measures the road, vehicles, materials and foliage. V4 measures the launch, shallows and water interface. Each capture freezes the world at 42 seconds and settles 64 animation frames. Noon, sunset, overcast and wet are separate fresh browser processes. Each weather report records the production bundle digest, hardware identity, rendering configuration and errors. The comparison sheets are native screenshots downsampled for presentation. Their RGB differences quantify the display change. The paired path-tracing fixture supplies the accuracy measurements.

**GPU.** The old bundle predates the public timing switch. The harness therefore requests the optional WebGPU `timestamp-query` feature and inserts the same beginning/end queries in the actual command-encoder render/compute pass descriptors for both builds. Leave the separate application `gpuTiming` switch off for these comparisons. Each pose warms for 100 frames. Four measurement blocks each wait for 36 harness callbacks and retain all complete renderer frames submitted before query readback, including scheduling bookends. Exact sample counts appear in the result. Query resolution and screenshot capture occur outside those blocks. The pass sum includes shadow, beauty and postprocessing work and excludes idle gaps, public-world CPU submission, and presentation. The per-frame GPU timeline span is also retained. These measurements are comparable hardware costs at the specified resolution.

**Motion.** V6 runs on its ordinary real-time clock. At approximately 22.5 seconds into the route the harness records about 14 seconds from the public canvas. MediaRecorder requests 30 fps, and the video retains the timestamps Chrome delivered. The report includes decoded, distinct and black frame counts, capture interval percentiles, app frame intervals, and bidirectional optical-flow-compensated luminance residuals at 384 × 216. Residuals include view-dependent reflections, moving water and legitimate lighting changes. The fixed-step deterministic harbor art-review clip is a separate deliverable.

**Component runs.** Each alternate changes only its named URL query on the final bundle. Suggested conditions are `probe=off`, `screenGI=off`, `screenGI=legacy`, `reflections=legacy` and `atmosphere=legacy`. The signs of GPU-time differences are relative to the complete candidate within that view. Material/bundle changes between the historical baseline and final require independent evidence beyond a difference in the two public frames.


**Sustained 1080p route.** The following runner verifies the production JavaScript digest, output/internal resolution and hardware WebGPU backend. It runs the ordinary 60-second V6 tour after an 11-second warm-up. A second browser samples every four seconds during a matching tour, with 16 callbacks per native GPU timestamp block. Each block records every render/compute pass and the corresponding frame spans. The first pass measures uninterrupted application frame intervals, independent of query readback. Both artifacts include the production URL, digest, adapter, errors and per-phase statistics. A single ordinary run cannot establish the separate three-repetition performance gate.

```powershell
node bench/transport/sustained-world.mjs http://127.0.0.1:PORT OUTPUT_DIR EXACT_JAVASCRIPT_SHA256 wet
```

**Traffic shadow controls.** The native draw census captures actual draw and drawIndexed commands from the moving road, harbor and aerial tour poses. It records the source mesh, material, render pass and submitted instance triangles. The summary cross-checks both native counts against renderer statistics. Set the buffer switch to capture float32 camera/cascade depths, RGBA8 cascade color and the converged 1080p road and aerial views. The close controls repeat at the V2 camera in noon, wet and night lighting. Run the same commands for each build using its own SHA and output directory. These captures are separate from performance measurement.

```powershell
$env:BIOTA_CENSUS_BUFFERS = '1'
node --import tsx bench/transport/geometry-census.mjs PUBLIC_URL OUT_DIR EXACT_JAVASCRIPT_SHA256
node bench/transport/close-vehicle-control.mjs PUBLIC_URL OUT_DIR EXACT_JAVASCRIPT_SHA256
python bench/transport/geometry-costs.py REFERENCE_DIR CANDIDATE_DIR
```

To compare two uninterrupted 60-second schedules, select `ordinary` for each run.

```powershell
node bench/transport/sustained-world.mjs PUBLIC_URL TIMING_DIR EXACT_JAVASCRIPT_SHA256 wet ordinary
python bench/transport/vehicle-timing.py REFERENCE_TIMING_DIR CANDIDATE_TIMING_DIR
```
