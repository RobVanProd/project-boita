# Native station submissions and browser cadence

The subsequent [production launch readiness study](LAUNCH_READINESS.md) includes the matched startup control and foreground first-traversal measurements for the released oak and complete vehicle fleet.

The corrected station fixture drew the production pickup panels at the near camera. The first pickup used 101,060 paint triangles and 8,616 chrome triangles. The second pickup retained its 4,778- and 262-triangle surfaces. The ordinary paced runs and the instrumented run have matching camera, vehicle and detail signatures at every frame. [Conditions and geometry inventories](media/submission/conditions.json)

## What the API calls show

The table reports the mean over 120 frames. The harness wraps the native W3C WebGPU draw, write, resource creation and submission methods. It classifies each call by the active Three.js pass and the original object's family, including the source of a mirrored traffic mesh. A uniform write is a queue write to a buffer with UNIFORM usage. Each GPU-queue submission can contain several commands.

| Recorded work per frame | Main scene | Three shadow cascades | Wet traffic reflection | Entire frame |
| --- | ---: | ---: | ---: | ---: |
| Native draw commands | 512.2 | 1,088.5 | 213.5 | 1,831.3 |
| Uniform buffer writes | 1,913.7 | 1,745.4 | 261.9 | 3,945.0 |
| All buffer writes | 1,929.5 | 1,766.4 | 261.9 | 3,981.8 |
| Uniform bytes written | 1,497,105 | 1,000,134 | 30,494 | 2,532,261 |
| All buffer bytes written | 1,615,748 | 1,115,590 | 30,494 | 2,766,360 |
| Queue submissions | 1.0 | 3.0 | 3.0 | 26.0 |

Vegetation contributed 179 main-scene draws and 437 draws across the shadow cascades per frame. The City fleet contributed 209, 448 and 163 draws in the main, cascades and wet-reflection passes respectively. The separate hero coupe added 57 main and 51 mirrored draws. The native counts measure work submitted. Uninstrumented pacing below measures wall-clock delivery without those wrappers. [Full pass and object-family census](media/submission/native-calls.csv) · [Draws by material](media/submission/material-draws.csv)

On a separate timestamped replay of the production-detail control, the median active GPU pass sum was 11.60 ms and the median first-to-last timestamp span was 31.16 ms. Computing each frame's span minus its active sum gives a median 19.46 ms of gaps. GPU scheduling, dependence on later submissions and other work can contribute to those gaps. The counters alone cannot allocate the gap to one cause.

## The first time through the route

The first-traversal spike reproduced with the near pickup enabled. Frame 66 created a synchronous WebGPU render pipeline for the boat's moulded deck material. Frames 71 and 72 created three additional pipelines. All four occurred in the main scene. The browser received 342,228 bytes of newly mapped buffers across frames 66–74. The trace recorded zero texture uploads in that window. The 67 ms, 90 ms and 60 ms main-thread long tasks overlapped frame submissions 66, 71 and 72. Three top-level minor collections in this window totalled 3.18 ms. The interval at frame 73 reached 288.9 ms.

This places first-use geometry and pipeline creation at the stall. CPU, driver and scheduler work can overlap. Chrome's JavaScript trace cannot assign the entire 288.9 ms to a single call. Frame 73's reported interval measures elapsed presentation time since the preceding callback. [Per-frame native calls, allocation bytes, long tasks and garbage collection](media/submission/first-traversal.csv) · [The four pipeline events](media/submission/conditions.json)

## Foreground presentation

A separate blank-page control measured 90 consecutive animation-frame intervals. Both Chrome modes reported a visible and focused document, a 1920 × 1080 screen, a median cadence interval of 18.0 ms and a 95th percentile of 18.1–18.2 ms. One early interval in each blank run exceeded 200 ms. The foreground measurement used a visible Chrome window, brought to the front, and the same High-profile 1920 × 1080 render target as the headless run. Browser animation callbacks are a scheduling and presentation proxy. The scanout time of the physical panel was not measured.

| Mode | Traversal | p95 interval | p99 interval | Longest interval | Median CPU submit |
| --- | --- | ---: | ---: | ---: | ---: |
| Foreground | First after 64 renders at the opening | 54.4 ms | 216.9 ms | 306.0 ms | 35.9 ms |
| Foreground | Three complete-route-warmed repeats, range | 54.3 ms | 54.3–54.4 ms | 54.3–54.5 ms | 34.9–36.2 ms |
| Headless | First after 64 renders at the opening | 36.3 ms | 179.0 ms | 287.0 ms | 30.0 ms |
| Headless | Three complete-route-warmed repeats, range | 36.3–53.6 ms | 36.4–54.5 ms | 36.4–54.7 ms | 29.9–32.2 ms |

The higher foreground submission and pacing times are specific to this Chrome and desktop session. About 18 ms between callbacks also means that a frame missing one callback often arrives near 36 ms. Compare the measured CPU submission, active GPU pass times, first-to-last GPU timestamp span and wall-clock interval independently. [Traversal summaries](media/submission/conditions.json) · [Raw paced frame times](media/submission/presentation-times.csv) · [Raw empty-page cadence](media/submission/empty-page-cadence.csv)

## Reducing vegetation submissions

The production change puts the current and previous wind strengths and times in Three.js's existing shared render uniform group. All plants use the same four values for each pass. Per-object transforms, textures, shadow casters, vertex positions, culling bounds, animated blades and the wind equations remain as authored.

The actual draw count stayed at 1,831.3 per frame. Uniform writes fell from 3,945.0 to 3,644.9 per frame. All 300.1 fewer writes occurred on vegetation, including 181.3 fewer writes in the shadow cascades. Mean uniform traffic fell from 2,532,261 to 2,488,170 bytes per frame. These are native queue calls and copied source bytes. [Per-pass and per-family counter comparison](media/submission/trial-native-calls.csv)

| Paired production-detail runs | Warmed throughput | Mean CPU render submission |
| --- | ---: | ---: |
| First control | 29.48 fps | 31.64 ms |
| First shared-wind candidate | 33.69 fps | 27.60 ms |
| Second control | 30.62 fps | 30.46 ms |
| Second shared-wind candidate | 31.56 fps | 29.52 ms |

Each row pools three ordinary headless traversals after the first complete traversal in its own Chrome process. Both pairs gained throughput and lowered mean CPU submission. The size of the gain varied with the browser session. These tests use the station geometry preceding the fork and verge-extension work, the production-asset fixture fix, the installed City fleet, and a native RX 7800 XT. All 480 measured camera, vehicle and active-panel signatures matched across the candidates. Four additional settled image pairs at 1920 × 1080 had just two pixels across the four frames with any channel difference above two levels. The largest channel difference was five on an 8-bit scale. [Individual runs, image differences and asset hashes](media/submission/trials.json) · [All raw paired frame intervals and CPU times](media/submission/trial-frame-times.csv)

**Wider tree groups.** A separate candidate widened each spatial vegetation batch from 128 to 256 metres while keeping the original placements. Its three warmed traversals reached 35.0–36.0 fps. The resulting frames showed small but coherent differences in vehicle reflections. In the four 1080p views, 301–2,004 pixels per frame exceeded eight levels in at least one channel. The release keeps the existing 128 m groups. [Per-frame image measurements](media/submission/trials.json)

**Preparing the coastal launch.** The trace with full object ancestry places the four cold pipelines on the launch's deck, glazing and skipper. In a separate control we rendered the opening once with the launch's nine visible meshes exempted from frustum culling, then waited for the GPU queue, restored culling and performed the standard stationary warm-up. The longest first-traversal interval fell from 287–304 ms in the ordinary controls to 36.3 ms. Completing the added preparation step took 3.43 seconds. That duration includes the ordinary opening draw and queue drain. Its incremental startup cost over an identical extra control draw was not measured. The release keeps its existing startup path. [Pipeline ancestry, preparation duration and first-traversal results](media/submission/trials.json)

## Reproduction

Start a local production build with the private City fleet and production-detail transport API. Allow one browser measurement on the GPU at a time. The foreground test opens a Chrome window. Keep it in front while the route runs.

```powershell
$preview = 'http://127.0.0.1:4173'
$output = 'bench/results/station-submission/baseline'
node bench/transport/submission-study.mjs $preview $output trace headless
node bench/transport/submission-study.mjs $preview $output pace foreground
node bench/transport/submission-study.mjs $preview $output pace headless
python bench/transport/submission-report.py $output bench/results/station-submission/report
```

To rerun the isolated options on the current tree, start three terminal sessions with the following commands. The builder keeps the current assets, changes only the tested uniform grouping or vegetation cell width in the build, and serves independent production previews on 5483, 5484 and 5485. The published A/B used the earlier street geometry. Changes to the current street can change the measured timings.

```sh
node bench/transport/submission-build.mjs control
node bench/transport/submission-build.mjs shared-wind
node bench/transport/submission-build.mjs wide-cells
```

For each build, run `submission-study.mjs` in `pace headless stills` mode. This saves the four visual controls after the uninstrumented pacing has finished. Run the control and shared-wind builds again in `trace headless` mode to count native commands. The scorer requires the same recipe, camera, vehicle poses and active geometry. To reproduce the launch test, select `pace headless prepare-launch` on the control build. The optional `prepare-control` executes the same additional draw and drain with normal frustum culling.

```powershell
python bench/transport/submission-compare.py bench/results/station-submission/trials.json bench/results/station-submission/control bench/results/station-submission/shared-wind bench/results/station-submission/wide-cells --trace bench/results/station-submission/control bench/results/station-submission/shared-wind
```
