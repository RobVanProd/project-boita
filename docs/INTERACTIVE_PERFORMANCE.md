# Navigation and foreground tour performance

## Navigation baseline

The released coastal street at `de902c0` met the proposed median startup budgets on the RX 7800 XT. Six foreground Chrome launches used the original private fleet, default V3 sunset street, High profile and native 1920 × 1080. The observed endpoint required both the public readiness flag and the loading screen to disappear. [Release conditions and all per-stage timings](media/interactive-performance/loading-baseline.json)

| Browser cache | Pair 1 | Pair 2 | Pair 3 | Median | Proposed budget |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 37.14 s | 35.23 s | 37.44 s | 37.14 s | 45 s |
| Warm | 26.18 s | 32.08 s | 26.04 s | 26.18 s | 30 s |

The first validated draw includes the launch's nine visible meshes, native WebGPU pipeline creation and the wait for previously submitted GPU work. Its median was 28.31 s cold and 21.29 s warm. All cold launches transferred about 115.79 MB. Each paired warm launch transferred about 0.011 MB. The local Vite preview supplied validators and `Cache-Control: no-cache`; Chrome revalidated the cached resources. The 32.08 s warm outlier had a 27.19 s first draw. These measurements support investigating first-render setup and submission before changing HTTP caching. The endpoint does not separate shader compilation from driver scheduling.

Each pair used a fresh browser profile for the cold run and reused that profile in a new browser process for the warm run. System file and driver caches persisted across the experiment. The result applies to Chrome 158, AMD driver 32.0.32029.2010 and release bundle `9fe24f12`. The current artist and lighting changes require a new release run. [Navigation recorder](../bench/transport/navigation-readiness.mjs) · [Receipt generator](../bench/transport/navigation-report.py)

## Interactive measurements

The foreground recorder starts from ordinary V6 wet at 42 s with the public clock held until the application declares readiness. The in-page observer releases the clock at that transition. It records the first complete 60-second tour and two subsequent complete-route-warmed tours in the same process. The camera, native effects, source fleet, vehicle simulation and browser animation loop are the production paths. A blank visible page measures callback cadence before navigation. The startup receipt distinguishes navigation, first draw and any route preparation. Each traversal retains its CPU update, CPU submission, intervals, focus changes, long tasks and first-callback delivery. [Foreground tour recorder](../bench/transport/foreground-tour.mjs)

The scoring threshold was set before the new recording. Each route needs p95 ≤ 33.3 ms, p99 ≤ 50 ms, and a mean interval ≤ 33.333 ms in every rolling ten-second window. The fixed timer tolerance is 0.2 ms. A missed display interval exceeds this tolerance. First-use stalls above 100 ms and repeatable intervals above 50 ms require investigation. GPU execution and first-to-last-pass span use a separately instrumented run. [Scoring implementation](../bench/transport/rolling-route.py)

## First integrated tour

The complete street at `840110b` missed the rolling 30 fps gate in all three traversals. They used the corrected private lamp masks and the ordinary curved-pane reflection setting. The camera passed the slower section on every run.

| Ordinary V6 wet, same foreground process | Mean | p95 | p99 | Maximum | Worst ten seconds | 35–55 s section |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First controllable tour | 37.95 fps | 33.5 ms | 50.2 ms | 100.2 ms | 27.50 fps | 560 frames / 20.001 s, 28.00 fps |
| First complete-route-warmed tour | 37.36 fps | 50.0 ms | 50.1 ms | 50.3 ms | 26.90 fps | 547 frames / 19.984 s, 27.37 fps |
| Second complete-route-warmed tour | 37.93 fps | 33.5 ms | 50.1 ms | 50.3 ms | 27.35 fps | 562 frames / 20.000 s, 28.10 fps |

The nominal 100.2 ms interval was the first pair of renderer callbacks after readiness. The two warmed runs peaked at 50.3 ms. The source of that initial delay remains under investigation. The initial V6 wet navigation took 44.524 s, including 5.662 s for windshield preparation, 28.757 s for the validated first street draw and 4.596 s for preparing the tour. These are single-run route-start figures. The V3 sunset cache-budget experiment above measures a different entry. On the first drive, median CPU submission rose from 16.6 ms in the opening 35 seconds to 33.0 ms at 35–45 seconds and 32.9 ms at 45–55 seconds. Simulation and update cost remained 2.1–2.2 ms. [Full distributions and per-stage startup receipt](media/interactive-performance/840110b/timing.json) · [Every interval and CPU sample](media/interactive-performance/840110b/frames.csv.gz) · [Every rolling window](media/interactive-performance/840110b/rolling-10s.csv.gz)

Reproduce on a local build with the owner’s fleet installed. Each recorder verifies the full JavaScript SHA-256.

```powershell
node bench/transport/navigation-readiness.mjs http://127.0.0.1:5185 bench/results/performance/loading BUNDLE_SHA256
python bench/transport/navigation-report.py bench/results/performance/loading bench/results/performance/loading.json
node bench/transport/foreground-tour.mjs http://127.0.0.1:5185 bench/results/performance/tours BUNDLE_SHA256
python bench/transport/foreground-tour-report.py bench/results/performance/tours bench/results/performance/scored
```


## Heavy-route submission study

The experiment freezes 240 poses along the production camera path from 44 to 52 seconds of V6 wet. Each candidate uses native 1920 × 1080, the same complete fleet, camera field of view, simulation samples, jitter and screen-light phase. After a complete eight-second route warm-up, two foreground sweeps record uninstrumented submission. A separate sweep captures the same four motion frames. CDP sampling, native draw and buffer counters, and WebGPU timestamps run separately. This excerpt isolates submission behavior. The three ordinary one-minute tours remain the release gate. [Focused recorder](../bench/transport/heavy-tour.mjs) · [Comparison and scoring](../bench/transport/heavy-tour-report.py)

The control submitted about 743 native main-pass draws, 344 traffic-mirror draws and 80, 356 and 374 draws in the three shadow cascades per frame. The main pass issued about 2,550 uniform-buffer writes, averaging 2.81 MB. Vegetation accounted for 1,065 of those writes and 2.31 MB. Against this load, the active GPU pass median was 12.19 ms and its first-to-last timestamp span was 41.55 ms. The instrumented CPU means included 5.63 ms for the wet mirror and 1.79, 4.50 and 4.86 ms for the three shadow cascades. The main pass's 31.43 ms includes these cascades. CPU samples also place object submission, uniform copying and GPUQueue.writeBuffer among the highest self-time stacks. [Native draw/write and timestamp trace](media/interactive-performance/heavy-tour/control-trace.json.gz) · [CPU profile](media/interactive-performance/heavy-tour/control-cpu-profile.json.gz)

| Focused candidate on the fixed original artwork | Median submission, runs 1 / 2 | Throughput, runs 1 / 2 | Four native frames |
| --- | ---: | ---: | --- |
| Production control, `840110b` | 34.8 / 34.3 ms | 26.60 / 27.01 fps | Control |
| Static building depth batches | 33.0 / 32.7 ms | 27.68 / 28.23 fps | One pixel above two code levels |
| Building and articulated fleet depth batches | 31.9 / 31.9 ms | 28.40 / 28.62 fps | Five pixels above two code levels |
| Building depth batches and retained foliage matrix buffers | 30.9 / 31.3 ms | 29.75 / 28.45 fps | One pixel above two code levels |
| Both depth changes and retained foliage buffers | 31.7 / 31.8 ms | 28.97 / 29.09 fps | One pixel above two code levels |
| All three changes and wet-reflection command bundles | 28.9 / 30.0 ms | 31.04 / 29.81 fps | One pixel above two code levels, maximum 3 |

![Matched heavy-tour submission and frame delivery](media/interactive-performance/heavy-tour/heavy-comparison.png)

The building grouping preserves rigid, opaque geometry and winding. The fleet experiment shares depth bindings while retaining the poses of rotating wheels and individual caster visibility in each cascade. In the foliage trial, the renderer retains native allocations containing unchanged instance-matrix arrays, identified by their exact source and update version. The pinned Three.js release uses a uniform buffer for instanced meshes containing up to 1,000 transforms. The tested implementation leaves lighting uniforms and other buffers on their usual update path. The largest four-frame channel difference was 13 out of 255. The source experiments leave complete registered image and pacing statistics. [Buildings](media/interactive-performance/heavy-tour/building.json) · [Fleet depth](media/interactive-performance/heavy-tour/fleet-depth.json) · [Foliage buffers](media/interactive-performance/heavy-tour/instance-uploads.json)

The combined depth and foliage trace reduced main-pass uniform writes from 2,550 to 2,310 and upload volume from 2.81 MB to 0.83 MB per frame. The two farthest cascades fell from approximately 514 and 538 writes to 304 and 316. Their instrumented CPU means dropped from 4.50 and 4.86 ms to 3.73 and 3.99 ms. The first-to-last GPU span moved from 41.55 to 40.17 ms, with active GPU execution at 12.19 and 12.32 ms. Two fleet depth groups cover 79 articulated casters and contain 14.41 MB of packed vertex/index data. The wet-reflection candidate records opaque donor draws in per-vehicle GPU command bundles; this last row still needs the close-road motion control and the complete normal route. [Combined depth and foliage results](media/interactive-performance/heavy-tour/combined.json) · [Wet-reflection trial](media/interactive-performance/heavy-tour/bundles.json)

A separate branch computed shore-foam normals with a specialised strip loop. It produced bit-identical Float32 normals, including degenerate strips. The isolated warmed CPU cost moved from about 0.042 to 0.007 ms per call. The production code retains Three's standard normal calculation. A larger cost in the earlier trace included the former geometric wake ribbon. [Isolated normal-kernel timings](media/interactive-performance/heavy-tour/foam-microtime.json)

The final ablation removed the 14.41 MB fleet depth table while retaining the building grouping, foliage upload guard and wet-mirror command bundles. It delivered **30.71 and 29.51 fps**, with median CPU submission of 29.6 and 29.9 ms. The packed fleet trial's roughly 0.3 fps advantage sits inside the variation between runs. The production code retains the original articulated fleet shadow representation. The focused experiment does not close the ordinary full-route 30 fps gate. [Ablation score](media/interactive-performance/heavy-tour/no-fleet.json) · [Raw samples](media/interactive-performance/heavy-tour/no-fleet-pace.json.gz)

The close-road holdout reads the two actual RGBA16F wet-road attachments at ten registered transit, close/far-detail, single-donor and restored-donor poses. Every donor coverage pixel matched and no shared hit moved by more than 2 cm. Five covered pixels in total differed by more than 0.01 linear radiance. The close control includes the additional experimental depth table; it does not enter the mirror donor scene. The raw captures also established a separate coverage defect in the previous hit-position attachment: the secondary target clears empty pixels to (0,0,0,1). The receiver read that last channel as coverage. Each comparison below uses the radiance target's physical coverage. [Full raw-buffer score](media/interactive-performance/heavy-tour/near-mirror.json) · [Capture and registration](../bench/transport/traffic-bundle-holdout.mjs) · [Scorer](../bench/transport/score-traffic-bundles.py)

![Pickup and registered wet-road reflection captures](media/interactive-performance/heavy-tour/near-mirror.jpg)

The subsequent wet-road correction and the registered articulated-driver proof are documented in [Wet-road hit coverage and articulated traffic](WET_TRAFFIC_COVERAGE.md).

## Ordinary tours with the repaired launch and articulated driver

The ordinary desktop build at `370ac61` ran three consecutive 60-second V6 wet tours in foreground Chrome at 1920 × 1080 on the Radeon RX 7800 XT. Each used the local production City Sample fleet. The bundle SHA-256 was `e3f6d5dfa706aacaa68783474af48b45ba69156d3e579fae1269e0fc5dd297b1`. The browser delivered a 16.7 ms median and 16.8 ms p95 on the empty page. [Empty-page intervals](media/interactive-performance/370ac61/empty-page.json)

| Tour and raw recording | Mean fps | p95 frame (ms) | p99 frame (ms) | Maximum (ms) | Slowest 10 s (fps) | Frames / measured seconds in 35–55 s | Heavy-section fps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [First](media/interactive-performance/370ac61/tour-first.json.gz) | 38.91 | 33.5 | 50.1 | 83.3 | 27.20 | 574 / 20.0004 | 28.70 |
| [Route-warmed 1](media/interactive-performance/370ac61/tour-warm-1.json.gz) | 39.47 | 33.4 | 50.0 | 50.3 | 28.75 | 583 / 20.0168 | 29.13 |
| [Route-warmed 2](media/interactive-performance/370ac61/tour-warm-2.json.gz) | 38.41 | 33.5 | 50.1 | 51.0 | 27.10 | 568 / 20.0004 | 28.40 |

All three traversals fell below 30 fps over a complete ten-second window. The first tour's slowest window began 31.77 seconds into the route. Between 35 and 40 seconds, it delivered 26.8 fps while median CPU render submission took 33.9 ms and scene update took 2.3 ms. The corresponding median submission remained above 31 ms in both of the next five-second sections. A registered rerun beginning at 34 seconds targets this heavier stretch. The first V6 wet navigation reached readiness in 44.66 s. The default navigation gate uses V3 and three separate cold/warm pairs. [Timing summary](media/interactive-performance/370ac61/timing.json) · [Every frame](media/interactive-performance/370ac61/frames.csv.gz) · [Every complete ten-second window](media/interactive-performance/370ac61/rolling-10s.csv.gz)

![All three ten-second rolling frame-rate curves on the repaired coastal tour](media/interactive-performance/370ac61/rolling-10s.png)

## Integrated default startup on the coastal street

The production build at `ca68956` includes the repaired launch, ground contact and posed windshield occlusion. These six foreground navigations used default V3 sunset, 1920 x 1080 High, Chrome 158, the RX 7800 XT and the installed City Sample fleet. Each pair used a new browser profile and reused it in a new browser process for its warm navigation. The served JavaScript SHA-256 was `ebaa5d1662fed2a592395b73248c8193050c849787633afc609610adbb1ff94a`. [All stage, cache and driver measurements](media/interactive-performance/ca68956/loading.json)

| Pair | Cold ready | Warm ready | Windshield preparation, cold / warm | Validated first draw, cold / warm |
| --- | ---: | ---: | ---: | ---: |
| 1 | [39.73 s](media/interactive-performance/ca68956/cold-1.json.gz) | [29.73 s](media/interactive-performance/ca68956/warm-1.json.gz) | 5.42 / 1.58 s | 26.42 / 23.25 s |
| 2 | [38.52 s](media/interactive-performance/ca68956/cold-2.json.gz) | [35.95 s](media/interactive-performance/ca68956/warm-2.json.gz) | 5.43 / 5.32 s | 25.07 / 25.44 s |
| 3 | [39.65 s](media/interactive-performance/ca68956/cold-3.json.gz) | [29.71 s](media/interactive-performance/ca68956/warm-3.json.gz) | 5.33 / 1.63 s | 25.72 / 23.10 s |

Median navigation-to-ready was **39.65 s cold** and **29.73 s warm**, inside the respective 45 s and 30 s budgets. Every cold navigation transferred 129,643,204 encoded HTTP bytes and every warm navigation transferred 13,060. The slower second warm start spent 3.74 s longer on windshield preparation and 2.19 s longer on its validated first draw than the first warm start. All six validated first draws included the nine visible launch meshes. The previous baseline medians were 37.14 s cold and 26.18 s warm. [Baseline conditions](#navigation-baseline)

## Submission at 34–42 seconds

The registered eight-second test begins inside the slow section of the ordinary tour. It advances the same camera and production traffic at 30 samples per second and saves four native moving frames. Its separate instrumented traversal attributes renderer object-callback time to each object family, excluding nested shadow-pass work from the main object's time. The callbacks include instrumentation overhead. The ordinary first traversal averaged 27.14 fps from 34–42 s. The focus harness produced 31.52 and 31.72 fps with the same release bundle. The full tour remains the acceptance measurement. [Native frame, draw, upload and timestamp trace](media/interactive-performance/370ac61/segment/control-trace.json.gz) · [CPU samples](media/interactive-performance/370ac61/segment/control-cpu-profile.json.gz)

| Main-pass object family | Average native draws per frame | Average object-callback CPU time | Average uniform writes |
| --- | ---: | ---: | ---: |
| Vegetation group | 210.2 | 7.32 ms | 785.7 |
| City Sample fleet | 291.0 | 6.61 ms | 790.0 |
| Terrain and water | 67.8 | 1.92 ms | 156.5 |
| Hero coupe | 63.0 | 1.70 ms | 239.0 |

The three shadow cascades took 2.36, 5.30 and 5.72 ms of instrumented CPU submission. All 191,633 native shadow draws were associated with their source meshes. Median active GPU execution was 16.55 ms and the median first-to-last GPU timestamp span was 36.47 ms. The trace grouped objects by hierarchy names, which assigned some settlement materials with tree names to vegetation. The two identified grass materials alone contributed 75.3 main-pass draws per frame. [Pass and object-family breakdown](media/interactive-performance/370ac61/segment/shared-atmosphere.json)

Sharing twelve render-wide sky and light-field uniforms changed focused throughput to 31.87 and 32.30 fps. Median CPU submission was 28.2 / 28.0 ms, compared with 28.2 / 28.3 ms for the control. Across four registered 1920 x 1080 frames, one pixel differed by more than two 8-bit channel levels. The small pacing difference leaves the full-route gate open. [Raw control intervals](media/interactive-performance/370ac61/segment/control-pace.json.gz) · [Raw shared-uniform intervals](media/interactive-performance/370ac61/segment/shared-atmosphere-pace.json.gz)

### Ground-cover submission trial

The experimental build on `ca68956` packs cells with the same grass geometry and material into a shared transform buffer. Every visible cell still issues its own native draw with its authored distance-dependent instance count. Hashes matched for the matrices of all 162,646 plants across 83 cells. This trial reduced median CPU submission on the two focused traversals from 27.2 / 27.6 ms to 26.1 / 26.1 ms. Throughput moved from 32.74 / 32.59 fps to 34.55 / 34.31 fps. [Control intervals and cell fingerprints](media/interactive-performance/ca68956/grass-submission/control-pace.json.gz) · [Candidate intervals and cell fingerprints](media/interactive-performance/ca68956/grass-submission/ground-pace.json.gz)

The four moving harbor captures and two street-height captures exposed a temporal discrepancy. Across 491,520 registered harbor samples, the full normal and diffuse-transport attachments agreed exactly, but 8,031 pixels changed motion by more than a quarter pixel. Up to 0.43% of the displayed harbor image differed by more than two channel levels. On the two closer street samples those fractions were 0.0042% and 0.0035%. That discrepancy prompted the fixed-camera, fixed-world test below before reconsidering grouped submission. [All registered images and buffer measurements](media/interactive-performance/ca68956/grass-submission/range-score.json) · [Original motion band](media/interactive-performance/ca68956/grass-submission/control-velocity.f16.gz) · [Grouped motion band](media/interactive-performance/ca68956/grass-submission/ground-velocity.f16.gz)

![A registered harbor view and the pixels where grass motion changed](media/interactive-performance/ca68956/grass-submission/bank-motion.jpg)


### Stationary-world motion vectors

Freezing the harbor camera, wind, traffic and simulation clock isolated an error in the ordinary build. During eight temporal sampling phases, 49,543 of 262,144 harbor samples reported motion greater than a quarter pixel. The worst was 0.5764 px. The most common error at each affected phase followed the renderer's subpixel camera offset. At the station, all 655,360 stationary samples stayed below the threshold. [Native baseline readback](media/interactive-performance/ca68956/grass-submission/control-steady-velocity.json.gz)

Three r181 selects the current projection for its velocity shader when the material first compiles. Production readiness prepares real camera views outside the temporal pass. A shader compiled while the temporal projection is unset can therefore measure the current camera jitter as motion. The corrected draw supplies the unjittered projection for lazy material compilation and restores the previous projection afterward. Temporal sampling, authored wind, vehicle movement and camera motion are still enabled during ordinary play. [Camera projection and preparation](../src/renderer/pipeline.ts)

| Registered stationary view | Samples across eight phases | Previous samples above 0.25 px | Corrected samples above 0.25 px | Maximum before / after |
| --- | ---: | ---: | ---: | ---: |
| Harbor bank | 262,144 | 49,543 | 0 | 0.5764 / 0.000516 px |
| Station pavement and verge | 655,360 | 0 | 0 | 0.000975 / 0.000975 px |

![Stationary harbor samples exceeding a quarter pixel across eight temporal phases](media/interactive-performance/ca68956/grass-submission/stationary-motion.png)

Four moving harbor views and two closer station views were registered separately. Correcting the motion projection changed 9,384 of 491,520 moving velocity samples by over 0.25 px. The transport samples matched exactly and one normal sample differed. At these poses the correction affected between 0.10% and 0.49% of displayed pixels by more than two levels in any 8-bit channel. [Corrected stationary readback](media/interactive-performance/ca68956/grass-submission/fixed-steady-velocity.json.gz) · [Moving buffer and image comparison](media/interactive-performance/ca68956/grass-submission/projection-score.json) · [Corrected frame 143 native motion band, y = 640](media/interactive-performance/ca68956/grass-submission/fixed-velocity.f16.gz)

We repeated the experimental grass submission test with the corrected projection on both sides. All 491,520 native samples in each of the velocity, normal and transport buffers matched bit for bit. One displayed pixel across the six 1920 × 1080 images changed by more than two 8-bit levels. The stationary results were also identical. The two focused 34–42 s traversals improved from 31.11 / 32.15 to 33.98 / 33.74 fps. Median render submission fell from 29.1 / 28.1 to 26.2 / 26.0 ms. The four p95 intervals were between 33.4 and 33.5 ms. These timings cover the focused trial on the frozen artwork. [Two-build replay measurements](media/interactive-performance/ca68956/grass-submission/fixed-ground-score.json) · [Corrected control intervals](media/interactive-performance/ca68956/grass-submission/fixed-pace.json.gz) · [Corrected shared-draw intervals](media/interactive-performance/ca68956/grass-submission/fixed-ground-pace.json.gz) · [Stationary shared-draw readback](media/interactive-performance/ca68956/grass-submission/fixed-ground-steady-velocity.json.gz)


On the integrated `b85f13d` shoreline, bank and driver build, a fresh foreground navigation on each side reproduced all four counts and all four maxima in the table. The corrected configuration retains one unjittered matrix across quality changes and uses the same projection for a linear diagnostic draw. The high-profile hardware pair uses the ordinary fleet and checks the stationary views immediately after startup, before the moving-replay warmup. [Integrated chart](media/interactive-performance/b85f13d/motion/comparison.png) · [Both registered cameras, per-phase counts and bundle hashes](media/interactive-performance/b85f13d/motion/score.json) · [Baseline readback](media/interactive-performance/b85f13d/motion/base-steady-velocity.json.gz) · [Corrected readback](media/interactive-performance/b85f13d/motion/fixed-steady-velocity.json.gz)

To repeat the fixed-world test, serve an immutable high-profile build locally, supply its JavaScript entry module's SHA-256, and use a fresh foreground Chrome window on the recorded adapter. Set `BIOTA_URL` and `BIOTA_BUNDLE` for that build in PowerShell.

```powershell
node --import tsx bench/transport/heavy-tour.mjs $env:BIOTA_URL bench/results/motion/control $env:BIOTA_BUNDLE steady 34
```

Repeat with the second build in `bench/results/motion/fixed`. The scorer checks camera equality, all eight jitter phases and finite values before plotting them.

```powershell
python bench/transport/steady-velocity-score.py bench/results/motion/score.json bench/results/motion/control/steady-velocity.json bench/results/motion/fixed/steady-velocity.json --chart bench/results/motion/comparison.png
```


### Shared vegetation draws on the corrected street

The grouped WebGPU draw path shares vertex bindings and transforms across compatible, opaque ground cells. Each source cell uses its individual wind-expanded frustum bounds and original distance-dependent blade count. Each visible cell still issues a native draw. The fitted tree, casting turf and other shadow casters retain their original draws. The scene exporter splits the shared buffer into its original named cells, and scene inspection sees all authored transforms between draws.

Across 240 registered frames on the b85f13d artwork, all **17,115** native source-cell draws matched by identity, instance count and index or vertex range. All **191,633** shadow draws matched by source, arguments and order in each of the three cascades. The hash of every matrix range matched for all 162,646 plants in 83 cells. The real-asset test additionally compared underlying materials, geometry, per-cell boxes and world positions of sampled vertices on the first, middle and last placements in each cell. [Native membership comparison](media/interactive-performance/b85f13d/ground/ground-calls.json) · [Real-asset regression](../tests/verge-scan.test.ts)

| Measured on the registered wet segment | Per-cell submission | Shared submission |
| --- | ---: | ---: |
| Native main-pass vegetation draws/frame | 149.4 | 149.4 |
| Main-pass vegetation object callbacks/frame | 149.4 | 85.1 |
| Main-pass vegetation uniform writes/frame | 604.7 | 347.5 |
| Vegetation CPU inside those callbacks | 5.1 ms | 3.0 ms |
| Median timed GPU execution | 16.91 ms | 16.78 ms |
| Median first-to-last timed GPU span | 33.55 ms | 33.23 ms |
| Shader modules constructed during readiness | 862 | 812 |
| Render pipelines constructed during readiness | 771 | 722 |

All 491,520 normal and transport samples matched. One sample in the velocity attachment changed geometric motion by 0.0165 px. Four pixels across six 1080p witnesses changed by more than two 8-bit channel levels. The largest channel difference was 8. Both stationary views reproduced the corrected projection results. The startup counts cover the instrumented navigations. Full navigation-to-ready and ordinary-route pacing remain separate acceptance measurements. [Corrected control trace](media/interactive-performance/b85f13d/ground/fixed-trace.json.gz) · [Grouped trace](media/interactive-performance/b85f13d/ground/fixed-ground-trace.json.gz) · [Stationary results](media/interactive-performance/b85f13d/ground/three-way.json)

A separate sixteen-frame diagnostic compared bytes at each native uniform-buffer write after the grouped trace finished. For render-group buffers it found 8,768 writes with the same destination, length and bytes as the immediately preceding write to the same GPU allocation. Those writes averaged 548 per frame and 48 bytes each. Object groups also repeated 448 writes. The CPU profiler sampled uniform dispatch and updates among the leading functions. These counts establish a candidate for a separate optimization experiment. [Per-group writes and type visits](media/interactive-performance/b85f13d/ground/uniform-writes.json) · [Control CPU samples](media/interactive-performance/b85f13d/ground/fixed-cpu-profile.json.gz) · [Grouped CPU samples](media/interactive-performance/b85f13d/ground/fixed-ground-cpu-profile.json.gz)

### Integrated roof and ground cover

Clean release `f701906` includes the surveyed garage roof, corrected camera-motion projection and shared grass submission. It loaded the complete installed vehicle fleet in foreground Chrome at native 1920 × 1080 on the RX 7800 XT. The first full V6 wet tour started as soon as the release became interactive. The next two traversals each followed a complete route. All **6,347** ten-second windows exceeded 30 fps. In the prior three-run release, the slowest windows were 27.20, 28.75 and 27.10 fps. These are full-build comparisons. [Raw intervals and CPU times](media/interactive-performance/f701906/frames.csv.gz) · [All rolling windows](media/interactive-performance/f701906/rolling-10s.csv.gz)

| Tour | Complete fps | p95 / p99 / maximum interval | Slowest ten seconds | 35–55 s intervals / elapsed | 35–55 s fps |
| --- | ---: | --- | ---: | --- | ---: |
| First | 41.86 | 33.4 / 33.4 / 83.4 ms | 31.45 fps | 651 / 20.0005 s | 32.55 |
| Warmed 1 | 39.32 | 33.4 / 50.0 / 50.1 ms | 30.45 fps | 629 / 20.0005 s | 31.45 |
| Warmed 2 | 40.92 | 33.4 / 33.5 / 50.2 ms | 30.25 fps | 619 / 20.0004 s | 30.95 |

The 83.4 ms interval was the first callback on the first traversal. Each tour met the predeclared 0.2 ms timer tolerance, and each exceeded the literal 33.3 ms p95 limit by 0.1 ms. The blank-page median callback interval was 16.7 ms. The loaded city fleet and the release, browser and graphics settings are recorded for each run. [First traversal](media/interactive-performance/f701906/tour-first.json.gz) · [Warmed traversal 1](media/interactive-performance/f701906/tour-warm-1.json.gz) · [Warmed traversal 2](media/interactive-performance/f701906/tour-warm-2.json.gz) · [Three-traversal chart](media/interactive-performance/f701906/rolling-10s.png)

![Prior and current ten-second rates on the first ordinary wet tour](media/interactive-performance/f701906/first-tour-comparison.png)

The focused station test failed at first interaction. The test stopped the ordinary loop when the loading screen disappeared and applied its registered camera without warming the opening pose. Its first sample began 99.9 ms after readiness. That draw's CPU submission took **384.7 ms**. The next two callback intervals were **383.4 ms** and **1,533.3 ms**. The camera remained stationary throughout those samples. The nine-mesh launch preparation was active, and the validated initial render took 27.38 s. The initial station pose differs from ordinary V2 by 0.43 metres and 1° of field of view.

| Focused station traversal | fps | p95 / p99 / maximum interval |
| --- | ---: | --- |
| First playable | 21.12 | 50.1 / 383.4 / 1,533.3 ms |
| Warmed 1 | 35.35 | 33.4 / 33.4 / 33.5 ms |
| Warmed 2 | 35.88 | 33.4 / 33.5 / 33.5 ms |
| Warmed 3 | 35.17 | 33.4 / 33.4 / 33.4 ms |

The ordinary one-minute route and the immediate station path exercise different starting views. The station startup defect keeps the overall interaction gate open. [Four focused traversals with camera/fleet fingerprints](media/interactive-performance/f701906/station-first-playable.json.gz) · [Pacing, heavy-section and station score](media/interactive-performance/f701906/timing.json)

## First shadow draw after station readiness

The 1.5-second opening hitch reproduced with the production V2 camera held still. It also reproduced with the nearby registered station camera. The same 1080p high wet release, full City fleet, time and driver were used for both fresh foreground traces. Each trace stopped the ordinary loop at the instant the loading overlay disappeared. The first eight samples kept the camera fixed. [Matched camera matrices, resource counts and full recordings](media/interactive-performance/f701906/first-use/opening.json)

| First instrumented submission | Unchanged V2 | Registered station | Registered station with preparation |
| --- | ---: | ---: | ---: |
| CPU submission | 370.9 ms | 417.8 ms | 40.5 ms |
| New native render pipelines on frame zero | 77 | 79 | 0 |
| New GPU buffers on frame zero | 1,389 | 1,434 | 29 |
| Elapsed from submission to first queue-completion callback | 1,538.6 ms | 1,587.0 ms | 90.5 ms |

On unchanged V2, the three sun-shadow cascades created 26, 24 and 27 pipelines. On the registered route, they created 78 across the first two frames. Two more came from a fishing gull in the main pass. Neither opening draw uploaded a texture. The queue-completion times include browser callback dispatch. [Unchanged camera trace](media/interactive-performance/f701906/first-use/default-trace.json.gz) · [Registered camera trace](media/interactive-performance/f701906/first-use/registered-trace.json.gz) · [Preparation trace](media/interactive-performance/f701906/first-use/candidate-trace.json.gz)

The candidate performs a second validated render of the settled scene before interaction. It also draws one gull with its three shared meshes temporarily exempt from frustum culling. It restores culling and resets the temporal history before input begins. This test used a clean local build of `30d509d` on `f701906`. [Exact candidate patch](media/interactive-performance/f701906/first-use/settled-draw.patch.gz) The second preparation took **1.94 s** in the uninstrumented run and **1.96 s** in the trace. One sea-grape shadow pipeline still appeared on the second registered frame.

In the separate uninstrumented runs, first submission fell from **384.7 to 32.8 ms**. The next two animation callbacks went from **383.4 and 1,533.3 ms** to **33.2 and 33.5 ms**. All 480 camera, vehicle-transform and detail fingerprints matched. [Released station pacing](media/interactive-performance/f701906/first-use/registered-pace.json.gz) · [Candidate station pacing](media/interactive-performance/f701906/first-use/candidate-pace.json.gz)

![First eight animation callback intervals before and after preparing the shadow draw](media/interactive-performance/f701906/first-use/opening.png)

The candidate still missed the focused first-traversal pacing target. Its first p95 was **50.1 ms**, p99 **66.7 ms**, and maximum **66.8 ms**. Each of the three warmed traversals had p95 **33.4 ms**. Both fresh registered traces found three more pipelines and 128 buffer allocations at sample 113 while drawing turf, oak leaves and oak wood into a shadow map. First-use CPU peaks also recur near samples 71 and 74. The six default-start loading measurements and later station frames remain open. The preparation is an experiment on the local build.

## Windshield and cabin work on the first station traversal

The two late peaks came from different passes. At station sample 74 the windshield first needed 2,953,200 additional bytes of triangle and intersection data. Its CPU update took 18.2 ms outside the separately timed skinning, scenery selection, posed packing and upload stages. At sample 113 the driver’s local sun map became active at a weight of 0.010. Its actual light ID matched the shadow draw. That projection created three pipelines for rooted turf, oak leaves and wood and 128 buffers. It accounted for 30.5 ms of the frame’s 59.4 ms CPU submission. [Stage timings and source fingerprints](media/interactive-performance/f701906/material-activation/activation.json) · [Control trace](media/interactive-performance/f701906/material-activation/control-trace.json.gz)

A separate candidate drew the local cabin shadow once during startup and prepacked static windshield geometry within one additional reflection radius. The first drive created none of the three cabin pipelines. The environment part of the map was ready, but the car still needed 90 per-part buffers and took 13.6 ms of the 15.9 ms cabin pass. The frame-74 windshield update fell to 0.5 ms outside the timed substages. At five active points, a new query of the scene index bypassed the cache and found the identical 23, 25, 25, 25 and 25 source placements and world matrices as the cache. All 480 registered camera, vehicle and detail snapshots matched. [Candidate trace](media/interactive-performance/f701906/material-activation/candidate-trace.json.gz) · [Patch on the settled-draw trial](media/interactive-performance/f701906/material-activation/residency-trial.patch.gz)

| First-playable station run | Settled shadow draw | Wider scenery preparation |
| --- | ---: | ---: |
| First traversal p95 / p99 / max | 50.1 / 66.7 / 66.8 ms | 50.1 / 50.2 / 50.2 ms |
| Frames per second across the first traversal | 29.63 | 29.38 |
| Warmed p95 across the next three traversals | 33.4 / 33.4 / 33.4 ms | 33.4 / 50.1 / 50.0 ms |
| Geometry packed at the opening | 82.59 MB | 123.02 MB |

The broader preparation increased packed geometry by **40.43 MB**. It left the first-traversal p95 above the 33.3 ms budget. This version stays in the experiments. The subsequent candidate restricts prepacking to spare capacity in the existing allocation and prepares the car's own close-shadow bindings. [All settled-control intervals](media/interactive-performance/f701906/material-activation/control-pace.json.gz) · [All candidate intervals and preparation costs](media/interactive-performance/f701906/material-activation/candidate-pace.json.gz)

## Cost of the relative foliage motion correction

The `0e67e2f` and `671da67` builds differ only in the image pipeline and temporal visibility shader. Each used the same high-profile 1080p foreground browser, RX 7800 XT, private fleet, route, exposure and rendering settings. After replaying the complete eight-second segment to warm it, the harness measured two passes over the 240 poses between 34 and 42 seconds.

| Warmed segment | Previous temporal resolve | Relative foliage motion |
| --- | ---: | ---: |
| Rate on passes one / two | 32.22 / 32.22 fps | 32.89 / 32.89 fps |
| p95 interval, both passes | 33.4 ms | 33.4 ms |
| p99 interval, passes one / two | 33.4 / 50.0 ms | 33.5 / 33.5 ms |
| Maximum interval, passes one / two | 33.5 / 50.0 ms | 33.5 / 50.1 ms |
| Median CPU submission, passes one / two | 28.2 / 27.9 ms | 27.8 / 27.5 ms |

The temporal correction preserved pacing in this registered part of the heavy route. Between-session variance and the 16.7 ms presentation cadence limit interpretation of the small average difference. [Current-art release control](media/interactive-performance/671da67/control-heavy.json.gz) · [Temporal candidate](media/interactive-performance/671da67/candidate-heavy.json.gz) · [Matched camera and four full-resolution image comparisons](media/interactive-performance/671da67/heavy.json)
