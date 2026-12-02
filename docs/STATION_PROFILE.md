# Station replay performance

The warmed 1080p wet replay spends more wall time submitting the scene and shadows than the GPU spends executing their draws. Across 120 fixed poses, median CPU submission was 29.3 ms and median summed GPU pass duration was 11.21 ms on native AMD RDNA 3 WebGPU. The CPU column below shows the median exclusive submission time. The GPU column shows mean timestamped execution per frame. CPU and GPU work can overlap.

| Pass | CPU submission (ms) | GPU execution (ms) |
| --- | ---: | ---: |
| Scene color, motion and material targets | 12.9 | 5.36 |
| Shadow cascade 0 | 3.5 | 0.89 |
| Shadow cascade 1 | 4.1 | 1.04 |
| Shadow cascade 2 | 4.2 | 0.85 |
| Road traffic reflections | 3.8 | 0.31 |
| Screen-space indirect light | 0.1 | 2.22 |

Across the same 120 frames the JavaScript sampling trace attributed 571 ms of self time to Three.js render-object submission, 386 ms to native GPU buffer writes and 322 ms to uniform-type dispatch. Matching the generated code spans against a source-mapped build of pinned Three.js 0.181.2 located `Renderer._renderObjectDirect` and `UniformsGroup.updateByType` in `build/three.webgpu.js` at lines 58727 and 59267. Sampling is approximate. [Replay definition](../bench/transport/station-replay.json) · [Timing harness](../bench/transport/station-replay.mjs)

## Parked wheels

The experiment merged the opaque wheel sections of each stationary City Sample car by original material. Every wheel triangle, UV and surface normal was carried into car-local geometry. Four parked cars fell from 158 to 115 meshes including their shadow casters. The A/B builds used otherwise identical scene source from `851d91f8`, the same installed private fleet and the same 1920 × 1080 high profile. Both ran on the same adapter, one Chrome instance at a time.

| Wet replay | Baseline | Parked wheels batched |
| --- | ---: | ---: |
| Median profiled CPU submission | 29.1 ms | 30.7 ms |
| Median summed GPU pass duration | 11.207 ms | 11.207 ms |
| Uninstrumented replay 1 | 28.68 fps | 28.66 fps |
| Uninstrumented replay 2 | 33.77 fps | 33.30 fps |
| Uninstrumented replay 3 | 33.62 fps | 33.76 fps |

All 120 profiled and 360 paced camera and traffic pose signatures matched across builds. Four converged frames at indices 0, 44, 83 and 119 differed at 15, 8, 7 and 4 pixels respectively out of 2,073,600. The largest channel difference was 7 on an 8-bit scale. The trial was rejected because fewer parked meshes produced no repeatable pacing gain on this route.

## Repeat the trial

Install the private City Sample fleet as described in the asset register. Start each build in a separate shell. The second build inserts the experimental helper only into that benchmark output. [Vehicle provenance](ASSET_LICENSES.md) · [Benchmark build](../bench/transport/parked-wheel-build.mjs)

```sh
node bench/transport/parked-wheel-build.mjs baseline
node bench/transport/parked-wheel-build.mjs batched
```

Run the measurements in this order with no other GPU benchmark running. Each paced invocation performs three passes of 120 frames. The optional `capture` mode writes the film and its four frame samples. Later project revisions may change the timing and image differences.

```sh
node bench/transport/station-replay.mjs http://127.0.0.1:5387 bench/results/parked-wheels/baseline-data wet profile
node bench/transport/station-replay.mjs http://127.0.0.1:5388 bench/results/parked-wheels/batched-data wet profile
node bench/transport/station-replay.mjs http://127.0.0.1:5388 bench/results/parked-wheels/batched-data wet pace
node bench/transport/station-replay.mjs http://127.0.0.1:5387 bench/results/parked-wheels/baseline-data wet pace
```
