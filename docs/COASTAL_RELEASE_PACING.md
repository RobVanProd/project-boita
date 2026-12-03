# Frame pacing on the combined coastal release

The ordinary wet tour on clean production build `a19b48d` stayed above 30 fps in all **6,530** complete ten-second windows. It **missed the frame-time target** on all three traversals. Each had a 36.2 ms p95 against a 33.3 ms target with a predeclared 0.2 ms tolerance. The separate first-playable roadside station reached a 1.543-second interval early in its first traversal. [Machine-readable results](media/interactive-performance/a19b48d/timing.json) · [Standing goal](BIOTA_STANDING_GOAL.md)

## First controllable minute and two warmed tours

Ordinary V6 wet began at simulation time 42 s with the production traffic, weather, camera and WebGPU effects. The first tour began 0.3 ms after readiness and loading-screen dismissal. Its first animation callback arrived 31.4 ms after the clock release. The subsequent tours reset to the same start pose in the same Chrome process. Every recorded callback is included. The browser stayed visible and focused throughout each measurement. [Recorder](../bench/transport/foreground-tour.mjs) · [Every interval and CPU sample](media/interactive-performance/a19b48d/frames.csv.gz)

| Traversal and raw recording | Frames / seconds | Mean fps | p95 / p99 (ms) | Peak (ms) | Slowest 10 s (fps) | Window begins (s) | Complete windows |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [First controllable](media/interactive-performance/a19b48d/tour-first.json.gz) | 2,516 / 60.083 | 41.88 | 36.2 / 36.3 | 88.9 | 32.99 | 44.08 | 2,171 |
| [Warmed 1](media/interactive-performance/a19b48d/tour-warm-1.json.gz) | 2,513 / 60.052 | 41.85 | 36.2 / 36.3 | 53.3 | 32.49 | 44.53 | 2,170 |
| [Warmed 2](media/interactive-performance/a19b48d/tour-warm-2.json.gz) | 2,536 / 60.049 | 42.23 | 36.2 / 36.3 | 52.7 | 32.78 | 43.36 | 2,189 |

Each rolling window starts on a callback and ends on the first callback at least ten seconds later. The p99 target of 50 ms and the 30 fps window floor both passed on their literal thresholds. The first tour's 88.9 ms peak was its opening telemetry interval. There were four, six and two intervals over 50.2 ms across the three tours. The first warmed run had six such intervals during seconds 38.7–44.6, and the second had two at 46.5 and 50.4 s. Across seconds 35–55 the median CPU render submission was 26.9, 27.1 and 26.8 ms respectively. GPU execution time was unmeasured in these foreground runs. [All rolling windows](media/interactive-performance/a19b48d/rolling-10s.csv.gz) · [Scorer](../bench/transport/rolling-route.py)

![Frame rate in every complete rolling ten-second window on the coastal tour](media/interactive-performance/a19b48d/rolling-10s.png)

The earlier `f701906` release passed the full three-tour gate with the same scorer. Its slowest windows were 31.45, 30.45 and 30.25 fps and its p95 was 33.4 ms in each run. Its empty-page median was 16.7 ms. Both scene contents and observed browser cadence changed between sessions, so this comparison cannot assign the p95 difference to a particular renderer change. [Earlier receipt](media/interactive-performance/f701906/timing.json) · [First-tour comparison](media/interactive-performance/a19b48d/first-tour-comparison.png)

## First-playable wet station

A fresh foreground Chrome process opened ordinary wet V2 with the registered station recorder. It replayed the same 120 poses four times. The 120 camera, fleet and detail fingerprints repeated exactly across all four traversals. The station sampler began 108.3 ms after public readiness. Frame zero took 566.9 ms to submit on the CPU. The next two callback intervals measured 568.1 and 1,542.6 ms. Both excursions cleared on the warmed traversals. The first traversal missed both percentile targets and the 100 ms first-use limit. The timing recorder cannot isolate all work during the 1,542.6 ms interval. [480 native samples and pose fingerprints](media/interactive-performance/a19b48d/station-first-playable.json.gz) · [Station recorder](../bench/transport/submission-study.mjs)

| Station traversal | Intervals | Mean fps | p95 (ms) | p99 (ms) | Peak (ms) | Intervals over 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First controllable | 119 | 18.35 | 69.6 | 568.1 | 1,542.6 | 2 |
| Warmed 1 | 119 | 29.93 | 36.3 | 53.1 | 54.3 | 0 |
| Warmed 2 | 119 | 28.16 | 53.3 | 54.3 | 54.4 | 0 |
| Warmed 3 | 119 | 28.42 | 36.3 | 53.9 | 54.2 | 0 |

## Configuration and reproduction

The December 3, 2026 recordings used Windows, foreground Chrome 158, native WebGPU High at 1920 × 1080, AMD Radeon RX 7800 XT with driver 32.0.32029.2010, and the local licensed City Sample fleet. The tours included ten vehicles from five model families and six traffic drivers. Source commit `a19b48db1658acc425d250a2ed07782da2405a7d` produced ordinary module `index-BZvvnTWl.js`, SHA-256 `52919b36d46dbeecc389c5e50d09e8cdfc012c15c123d350dcc79f1aeca647c0`. V6 wet reported readiness at 42.470 seconds on this navigation, including 28.821 s for its validated first draw. This single wet navigation provides a timestamp for the first drive. The default-start loading budget uses its own paired cold and warm measurements.

The empty foreground Chrome page recorded 120 callbacks with an 18.0 ms median, 18.2 ms p95 and one 214.6 ms outlier. Windows reported a 3200 × 1800 desktop mode at 60 Hz and a nominal compositor period of 16.667 ms in five independent samples. Chrome's requestAnimationFrame interval measures a different stage from the desktop's nominal refresh. The measured discrepancy leaves its cause unresolved. The 0.2 ms scoring tolerance was held fixed. [Browser cadence control](media/interactive-performance/a19b48d/empty-page.json) · [Windows compositor samples](media/interactive-performance/a19b48d/desktop-cadence.json)

Use the clean production source and its matching local fleet. Point both commands at the same release, keep Chrome in the foreground, and give the run a fresh output directory. The tour recorder checks the served module hash and the scorer verifies the station source and bundle against it. The scorer retains every valid interval and window.

```powershell
$preview = 'http://127.0.0.1:5185/'
$bundle = '52919b36d46dbeecc389c5e50d09e8cdfc012c15c123d350dcc79f1aeca647c0'
$run = 'bench/results/local-release-pacing'
node bench/transport/foreground-tour.mjs $preview "$run/tours" $bundle
node bench/transport/submission-study.mjs $preview "$run/station" pace foreground first-playable
python bench/transport/foreground-tour-report.py "$run/tours" "$run/report" --station "$run/station/pace-foreground.json" --baseline docs/media/interactive-performance/f701906
```

## Preparing the sun shadow before the first station frame

A private trial added a second validated draw at the ordinary opening camera before High-profile WebGPU accepts input. It repeated the zero-time scene update after the initial beauty pass and submitted the three meshes of one seabird to prepare the shared shadow variants. Culling and temporal history were restored afterward. V6 uses its existing tour preparation. The production control used the original opening. The patch applies to `a19b48d`; both builds passed TypeScript and the two culling-restoration tests. [Patch against the release](media/interactive-performance/a19b48d/settled-draw/settled-draw.patch.gz)

The private draw removed both first-use intervals above 100 ms in the registered 1080p station run. Opening CPU submission fell from **566.9 to 32.6 ms**. The first two callback intervals fell from **568.1 and 1,542.6 ms** to **17.5 and 54.3 ms**. The candidate's 88.6 ms maximum occurred at pose 115. Both cases used the same 192 public asset inputs, starting camera and 480 camera/fleet/detail fingerprints. Blank-page median cadence was 17.7 ms for the control and 17.9 ms for the candidate. Visual equivalence at every pixel is outside these timing and transform checks. [Control samples](media/interactive-performance/a19b48d/station-first-playable.json.gz) · [Candidate samples](media/interactive-performance/a19b48d/settled-draw/candidate-pace.json.gz) · [Comparison and hashes](media/interactive-performance/a19b48d/settled-draw/comparison.json)

| Traversal | Released mean fps | Candidate mean fps | Released p95 / p99 / max (ms) | Candidate p95 / p99 / max (ms) |
| --- | ---: | ---: | ---: | ---: |
| First controllable | 18.35 | 32.81 | 69.6 / 568.1 / 1,542.6 | 36.3 / 54.3 / 88.6 |
| Warmed 1 | 29.93 | 35.96 | 36.3 / 53.1 / 54.3 | 36.2 / 36.3 / 36.7 |
| Warmed 2 | 28.16 | 32.48 | 53.3 / 54.3 / 54.4 | 36.3 / 53.7 / 53.9 |
| Warmed 3 | 28.42 | 35.13 | 36.3 / 53.9 / 54.2 | 36.3 / 36.3 / 36.6 |

The second validated draw took **1.959 s**. From navigation to readiness the control took 38.977 s and the candidate 43.124 s, an observed increase of 4.148 s across these two fresh browser processes. The initial validated beauty draw took 28.499 and 28.547 s respectively. The stage timer isolates the added work more closely than the end-to-end difference. These two wet openings do not establish the default navigation budget, which uses three cold/warm pairs per build.

The trial supports using the second draw to address the opening hitch. This station trial left the default navigation budget unresolved. The paired default openings below measure it separately. The 36.3 ms first p95 and 54.3 ms first p99 exceed the existing thresholds including the fixed timer allowance. The candidate was tested at source `a8d3fb00897ac17c5116758f78f6d52e0ea5af2f`, with module SHA-256 `c288c9dbf694d2e7e1b87ae2230796280436a8e75c48e19ba8c7e75854162240`.

## Default navigation with and without shadow preparation

The six matched pairs supported integrating the settled draw to fix the first-use hitch. On all six released V3 sunset openings, the first 24 delivered frame intervals included a stall of 935.6–1,060.1 ms. None of the six candidate openings exceeded 54.3 ms. The same fix removed both stalls above 100 ms on the separate wet station traversal. The added stage took a median of 1.287 s during cold loading and 1.286 s during warm loading. Both builds passed the 45-second cold median budget and missed the 30-second warm median budget. The measured tradeoff supports the hitch correction while the warm-start and frame-time requirements remain open. The public street source stayed at `a19b48d` throughout this trial. [Timing, thresholds and raw-recording hashes](media/interactive-performance/a19b48d/settled-draw/default-navigation/navigation-comparison.json)

| Default navigation, seconds to interaction | Released pair 1 / 2 / 3 | Candidate pair 1 / 2 / 3 | Released median | Candidate median | Budget |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold profile | 44.249 / 40.046 / 45.334 | 46.689 / 42.120 / 40.528 | 44.249 | 42.120 | 45 s |
| Warm profile | 32.164 / 32.162 / 31.789 | 32.579 / 33.065 / 32.571 | 32.162 | 32.579 | 30 s |

Each warm matched pair took longer with the extra draw. The increases were 0.415, 0.902 and 0.782 s, giving a median paired increase of **0.782 s**. The difference between the two warm medians was **0.417 s**. Cold paired changes were +2.439, +2.074 and −4.806 s. Their spread prevents attributing a cold-start speedup to the candidate. Median times for the first validated beauty draw alone were 30.272 and 26.451 s cold, and 24.867 and 24.504 s warm, respectively. The extra stage ran after that draw in each candidate launch.

| Build and cache | Peak in opening 24 callbacks, each pair (ms) | Intervals over 100 ms in 72 samples | Per-navigation network bytes |
| --- | ---: | ---: | ---: |
| Released, cold | 957.0 / 974.6 / 1,060.1 | 7 | 149,879,269 |
| Candidate, cold | 53.5 / 36.3 / 36.4 | 0 | 149,879,368 |
| Released, warm | 995.3 / 950.1 / 935.6 | 6 | 16,461 |
| Candidate, warm | 53.4 / 53.9 / 54.3 | 0 | 16,461 |

Each opening used the normal V3 sunset camera, ordinary private fleet, High WebGPU at native 1920 × 1080 and a separate foreground Chrome process. Readiness required the public flag and dismissal of the loading screen. Each pair used a fresh browser profile for cold and reopened the same profile for warm. Filesystem and driver caches persisted. The builds alternated starting order within matched pair blocks, with the release first in blocks one and three. Per-request byte counts, shader preparation measurements, GPU queue completion witnesses and actual callback timestamps are preserved for each opening. The immutable recorder supports a fourth argument selecting a pair number, allowing reproduction of this order. [Exact recorder used](media/interactive-performance/a19b48d/settled-draw/default-navigation/navigation-readiness.mjs.gz)

| Complete raw navigation records | Pair 1 | Pair 2 | Pair 3 |
| --- | --- | --- | --- |
| Released cold | [1](media/interactive-performance/a19b48d/settled-draw/default-navigation/control-cold-1.json.gz) | [2](media/interactive-performance/a19b48d/settled-draw/default-navigation/control-cold-2.json.gz) | [3](media/interactive-performance/a19b48d/settled-draw/default-navigation/control-cold-3.json.gz) |
| Candidate cold | [1](media/interactive-performance/a19b48d/settled-draw/default-navigation/candidate-cold-1.json.gz) | [2](media/interactive-performance/a19b48d/settled-draw/default-navigation/candidate-cold-2.json.gz) | [3](media/interactive-performance/a19b48d/settled-draw/default-navigation/candidate-cold-3.json.gz) |
| Released warm | [1](media/interactive-performance/a19b48d/settled-draw/default-navigation/control-warm-1.json.gz) | [2](media/interactive-performance/a19b48d/settled-draw/default-navigation/control-warm-2.json.gz) | [3](media/interactive-performance/a19b48d/settled-draw/default-navigation/control-warm-3.json.gz) |
| Candidate warm | [1](media/interactive-performance/a19b48d/settled-draw/default-navigation/candidate-warm-1.json.gz) | [2](media/interactive-performance/a19b48d/settled-draw/default-navigation/candidate-warm-2.json.gz) | [3](media/interactive-performance/a19b48d/settled-draw/default-navigation/candidate-warm-3.json.gz) |

## Deployed readiness correction

Production commit `a705d6fdc12cfab47ba162a9a2a5b4ee465f689c` now applies the validated shadow preparation before interaction on High WebGPU openings other than V6. On the capture workstation, the ordinary root serves module `index-WF1KCDUQ.js`, SHA-256 `0112762881444b6e4b852a5442e6a2c7daa037c5a5625fbf8d44ed13e03a3500`. Promotion replaced the ordinary HTML entry after verifying the new module over HTTP. All 210 other existing files and seven served licensed vehicle payloads retained their hashes. [Open the workstation preview](http://127.0.0.1:5185/) · [Deployment receipt](media/interactive-performance/a19b48d/settled-draw/production/promotion.json.gz)

The published source, build configuration, lockfile and 192 public inputs including the private fleet match the measured `a8d3fb0` candidate. The two 1,735,886-byte compiled modules match exactly after substituting the two embedded source commit strings. This ties the six candidate V3 openings and four focused V2 station traversals above to the integrated renderer. Those timings came from the candidate build. The earlier three V6 tours and the 48-view matrix came from `a19b48d`. The exact-release V6 repeat is documented below. The 48-view matrix has not been repeated after promotion. V6 continues through its existing tour-preparation branch. [Source and binary comparison](media/interactive-performance/a19b48d/settled-draw/production/identity.json)

After promotion, a fresh foreground Chrome page rendered the bare V3 sunset opening and switched to the V7 harbor camera on native RX 7800 XT WebGPU High at 1920 × 1080. Both views reported the working launch, skipper, moored sloop, and ten City Sample vehicles from five families. Startup submitted 14 launch meshes in the initial draw, then three seabird meshes in the settled draw. The page recorded zero network, console, geometry and asset errors. The clean checkout passed all 146 TypeScript tests, one Python test and the production build. GitHub Actions passed the source checks and ordinary, lab and oak builds. [Post-deployment native diagnostics](media/interactive-performance/a19b48d/settled-draw/production/native.json.gz) · [Production CI](https://github.com/RobVanProd/project-boita/actions/runs/47111769507)

## Three full tours on the deployed build

All **6,285 complete ten-second windows** on the deployed `a705d6f` build stayed above 30 fps. The slowest delivered **31.17 fps**. Every traversal passed the 50 ms p99 and recorded zero intervals over 100 ms. The combined pacing gate remains open because the 36.1–36.2 ms p95 exceeds the 33.3 ms target with the predeclared 0.2 ms tolerance. [Complete distributions](media/interactive-performance/a705d6f/timing.json) · [All 7,283 intervals](media/interactive-performance/a705d6f/frames.csv.gz) · [All rolling windows](media/interactive-performance/a705d6f/rolling-10s.csv.gz)

| Native V6 wet tour and raw recording | Frames / seconds | Mean fps | p95 / p99 (ms) | Peak (ms) | Slowest 10 s (fps) | Window begins (s) | Windows |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [First controllable](media/interactive-performance/a705d6f/tour-first.json.gz) | 2,419 / 60.073 | 40.27 | 36.2 / 36.3 | 89.0 | 31.34 | 43.89 | 2,090 |
| [Warmed 1](media/interactive-performance/a705d6f/tour-warm-1.json.gz) | 2,418 / 60.089 | 40.24 | 36.2 / 36.4 | 54.5 | 31.17 | 42.68 | 2,084 |
| [Warmed 2](media/interactive-performance/a705d6f/tour-warm-2.json.gz) | 2,446 / 60.057 | 40.73 | 36.1 / 36.3 | 66.8 | 31.34 | 33.07 | 2,111 |

The bare foreground page measured 18.0 ms median and 18.1 ms p95 across 120 callbacks. The ordinary street then reached readiness in 41.065 s; recording started 0.1 ms later and the first callback arrived 30.2 ms after release. Each route used the same wet V6 start at simulation time 42 s, native Chrome 158 on the RX 7800 XT, High 1920 × 1080 internal and output, ten licensed City vehicles, and the deployed JavaScript digest `0112762881444b6e4b852a5442e6a2c7daa037c5a5625fbf8d44ed13e03a3500`. Source provenance was clean, foreground focus held, and the recorder observed zero dropped or invalid telemetry samples. The startup receipt confirms V6 took its tour-preparation branch. [Empty-page control](media/interactive-performance/a705d6f/empty-page.json)

The first run's largest interval was its opening 89.0 ms sample. On the warmed runs the longer intervals clustered around seconds 47–48 and 33–34 respectively. During seconds 35–55 the three tours delivered 32.01, 32.10 and 32.10 fps, with median CPU submission at 28.6, 28.5 and 28.4 ms. The bursts occurred at different times, which leaves their cause unresolved. Both the preceding build and this release passed every measured rolling window and missed the p95 target. [First-tour comparison against the preceding build](media/interactive-performance/a705d6f/first-tour-comparison.png)

![Delivered frame rate for all rolling ten-second windows on the deployed release](media/interactive-performance/a705d6f/rolling-10s.png)

## Three integrated bank and cabin tours before the second grip reset

On deployed source `e3d1d74`, the bank field, forecourt, and corrected skin mask passed 6,565 ten-second windows at 30 fps or higher across three native 1080p foreground runs. The slowest was 31.40 fps. Frame-time p95 was 33.4 ms on every run, inside the declared 0.2 ms timer allowance. Largest intervals were 83.3, 50.1 and 50.1 ms. This test precedes the final hand pose at `c878276`, which was verified in the native V5 and V7 views and with a 281-angle contact sweep. [Per-run timings](media/driver-overhand/tours/timing.json) · [Every sampled interval](media/driver-overhand/tours/frames.csv.gz) · [Grip reset](DRIVER_OVERHAND.md)

## First beauty draw and windshield preparation

One foreground A/B pair tested completing windshield preparation after the initial beauty submission for the registered harbor opening. Both paths still drained the queue and drew settled shadows before accepting input. The matched warm opening changed from 37.446 to 36.086 seconds and the cold opening from 45.672 to 44.797 seconds. The first 24 intervals peaked at 50.3 ms or less in all four openings. One pair does not establish a median, and the candidate stayed outside the release.

On that baseline warm opening, 9.163 seconds elapsed before the first queue fence and 17.537 seconds elapsed from requesting it until completion. The queue wait can include compilation, transfers, and submitted GPU work. The next diagnosis needs separate pipeline, submission and pass times during the first validated beauty draw. [Native startup experiment](media/coastal-candidate/startup-overlap.json)

## Current coastal build after the wet reflection correction

The clean `ed73a17` preview with the accepted overhand grip, curb drainage and corrected wet pickup reflection completed the first controllable V6 traversal and two warmed 60-second traversals on the RX 7800 XT. All 6,447 rolling ten-second windows reached 30 fps. The tour and the matched reflection captures use the same deployed JavaScript hash.

| Run | Mean fps | Slowest ten-second window | P95 frame interval | P99 frame interval | Longest interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| First controllable | 40.88 | 31.05 fps | 33.4 ms | 49.9 ms | 83.4 ms |
| Route warmed 1 | 41.56 | 31.60 fps | 33.4 ms | 33.5 ms | 50.1 ms |
| Route warmed 2 | 41.34 | 31.00 fps | 33.4 ms | 33.5 ms | 50.2 ms |

The three 1080p High tours meet the scoped rolling, percentile and first-use tests with the predeclared 0.2 ms allowance. The empty foreground page had p95 delivery at 16.8 ms and one longer interval of 216.7 ms. Two first-run intervals exceeded 50 ms plus the allowance. These tours do not isolate the reflection shader cost or measure the default warm opening. [Per-run timings](media/coastal-ed73a17/timing.json) · [Every delivered callback](media/coastal-ed73a17/frames.csv.gz) · [Every complete window](media/coastal-ed73a17/rolling-10s.csv.gz) · [Matched reflection captures](WET_TRAFFIC_REFLECTION_EDGES.md)

## Native pacing with the surface breakers

The clean `d1c0706` build ran the ordinary wet V6 coastal tour at native 1920 × 1080 on the RX 7800 XT in foreground Chrome. The first tour began 0.1 ms after readiness and continued through the entire 60-second route. The other two tours reset to the same time and pose in the same browser. The empty foreground control had 16.9 ms p95 and kept one 216.6 ms interval. All 6,360 registered ten-second windows reached 30 fps. [Settings, per-run timings and browser cadence](media/coastal-d1c0706/timing.json) · [All 7,344 delivered intervals](media/coastal-d1c0706/frames.csv.gz) · [All complete windows](media/coastal-d1c0706/rolling-10s.csv.gz)

| Ordinary tour | Average fps | Slowest ten seconds | p95 | p99 | Maximum | Seconds 35–55 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 40.99 | 31.70 fps | 33.4 ms | 33.5 ms | 50.2 ms | 32.30 fps |
| Warm 1 | 40.53 | 30.40 fps | 33.4 ms | 33.5 ms | 50.1 ms | 31.10 fps |
| Warm 2 | 40.70 | 30.35 fps | 33.4 ms | 50.0 ms | 50.2 ms | 30.68 fps |

![All measured ten-second windows on the three foreground coastal tours](media/coastal-d1c0706/rolling-10s.png)

Each tour passes the interval thresholds with the fixed 0.2 ms timer allowance. The first browser animation callback reached the recorder 127.9 ms after the clock release. Its browser-assigned timestamp is 81.5 ms after release and the first saved interval begins there. The 127.9 ms leading delay sits outside the interval statistics above and its cause remains unresolved. Warm callback delivery took 28.1 and 28.6 ms. [First raw route receipt](media/coastal-d1c0706/tour-first.json.gz) · [Warm run 1](media/coastal-d1c0706/tour-warm-1.json.gz) · [Warm run 2](media/coastal-d1c0706/tour-warm-2.json.gz)

On a fresh V2 wet opening of the same build, the focused station replay missed the first-run percentile limits. It measured 28.45 fps, 50.0 ms p95, 66.7 ms p99 and a 100.0 ms maximum. The longest interval was at sample 115. The three warm repeats reached 32.16, 32.16 and 32.31 fps and passed with the fixed timer allowance. The replay holds the 120 recorded camera states, production fleet and time seed, and records every interval. Each short pass is about four seconds. The ten-second window results apply to the ordinary full tour. GPU pass times and the cause of the first-run delay require a focused trace. [Raw station timings and 480 scene fingerprints](media/coastal-d1c0706/station-first-playable.json.gz)

```powershell
node bench/transport/foreground-tour.mjs $preview "$run/tours" $bundle
node bench/transport/submission-study.mjs $preview "$run/station" pace foreground first-playable
python bench/transport/foreground-tour-report.py "$run/tours" "$run/report" --station "$run/station/pace-foreground.json" --baseline docs/media/coastal-ed73a17
```
