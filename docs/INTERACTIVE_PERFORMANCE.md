# Navigation and foreground tour performance

## Navigation baseline

The released coastal street at `de902c0` met the proposed median startup budgets on the RX 7800 XT. Six foreground Chrome launches used the original private fleet, default V3 sunset street, High profile and native 1920 Ã— 1080. The observed endpoint required both the public readiness flag and the loading screen to disappear. [Release conditions and all per-stage timings](media/interactive-performance/loading-baseline.json)

| Browser cache | Pair 1 | Pair 2 | Pair 3 | Median | Proposed budget |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold | 37.14 s | 35.23 s | 37.44 s | 37.14 s | 45 s |
| Warm | 26.18 s | 32.08 s | 26.04 s | 26.18 s | 30 s |

The first validated draw includes the launch's nine visible meshes, native WebGPU pipeline creation and the wait for previously submitted GPU work. Its median was 28.31 s cold and 21.29 s warm. All cold launches transferred about 115.79 MB. Each paired warm launch transferred about 0.011 MB. The local Vite preview supplied validators and `Cache-Control: no-cache`; Chrome revalidated the cached resources. The 32.08 s warm outlier had a 27.19 s first draw. These measurements support investigating first-render setup and submission before changing HTTP caching. The endpoint does not separate shader compilation from driver scheduling.

Each pair used a fresh browser profile for the cold run and reused that profile in a new browser process for the warm run. System file and driver caches persisted across the experiment. The result applies to Chrome 158, AMD driver 32.0.32029.2010 and release bundle `9fe24f12`. The current artist and lighting changes require a new release run. [Navigation recorder](../bench/transport/navigation-readiness.mjs) Â· [Receipt generator](../bench/transport/navigation-report.py)

## Interactive measurements

The foreground recorder starts from ordinary V6 wet at 42 s with the public clock held until the application declares readiness. The in-page observer releases the clock at that transition. It records the first complete 60-second tour and two subsequent complete-route-warmed tours in the same process. The camera, native effects, source fleet, vehicle simulation and browser animation loop are the production paths. A blank visible page measures callback cadence before navigation. The startup receipt distinguishes navigation, first draw and any route preparation. Each traversal retains its CPU update, CPU submission, intervals, focus changes, long tasks and first-callback delivery. [Foreground tour recorder](../bench/transport/foreground-tour.mjs)

The scoring threshold was set before the new recording. Each route needs p95 â‰¤ 33.3 ms, p99 â‰¤ 50 ms, and a mean interval â‰¤ 33.333 ms in every rolling ten-second window. The fixed timer tolerance is 0.2 ms. A missed display interval exceeds this tolerance. First-use stalls above 100 ms and repeatable intervals above 50 ms require investigation. GPU execution and first-to-last-pass span use a separately instrumented run. [Scoring implementation](../bench/transport/rolling-route.py)

## First integrated tour

The complete street at `840110b` missed the rolling 30 fps gate in all three traversals. They used the corrected private lamp masks and the ordinary curved-pane reflection setting. The camera passed the slower section on every run.

| Ordinary V6 wet, same foreground process | Mean | p95 | p99 | Maximum | Worst ten seconds | 35–55 s section |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First controllable tour | 37.95 fps | 33.5 ms | 50.2 ms | 100.2 ms | 27.50 fps | 560 frames / 20.001 s, 28.00 fps |
| First complete-route-warmed tour | 37.36 fps | 50.0 ms | 50.1 ms | 50.3 ms | 26.90 fps | 547 frames / 19.984 s, 27.37 fps |
| Second complete-route-warmed tour | 37.93 fps | 33.5 ms | 50.1 ms | 50.3 ms | 27.35 fps | 562 frames / 20.000 s, 28.10 fps |

The nominal 100.2 ms interval was the first pair of renderer callbacks after readiness. The two warmed runs peaked at 50.3 ms. The source of that initial delay remains under investigation. The initial V6 wet navigation took 44.524 s, including 5.662 s for windshield preparation, 28.757 s for the validated first street draw and 4.596 s for preparing the tour. These are single-run route-start figures. The V3 sunset cache-budget experiment above measures a different entry. On the first drive, median CPU submission rose from 16.6 ms in the opening 35 seconds to 33.0 ms at 35–45 seconds and 32.9 ms at 45–55 seconds. Simulation and update cost remained 2.1–2.2 ms. [Full distributions and per-stage startup receipt](media/interactive-performance/840110b/timing.json) · [Every interval and CPU sample](media/interactive-performance/840110b/frames.csv.gz) · [Every rolling window](media/interactive-performance/840110b/rolling-10s.csv.gz)

Reproduce on a local build with the ownerâ€™s fleet installed. Each recorder verifies the full JavaScript SHA-256.

```powershell
node bench/transport/navigation-readiness.mjs http://127.0.0.1:5185 bench/results/performance/loading BUNDLE_SHA256
python bench/transport/navigation-report.py bench/results/performance/loading bench/results/performance/loading.json
node bench/transport/foreground-tour.mjs http://127.0.0.1:5185 bench/results/performance/tours BUNDLE_SHA256
python bench/transport/foreground-tour-report.py bench/results/performance/tours bench/results/performance/scored
```
