# Station oak, surrounding verge and production replay

The earlier ten-metre pass established the rooted verge, wet-soil response and the coupe's clear-sheet windshield calculation. This pass revisits the tree above that ground, extends the planted margin, and measures the actual fleet configuration at the station. [Earlier comparisons](STATION_ACCEPTANCE.md)

## The fork and crown

The station oak now grows from a continuous trunk into tapered scaffold limbs. The neutral-material comparison leaves the fork shape visible without bark color or the new normal map. The studio provides close, mid-distance and crown views under front light, backlight and overcast skies. [Geometry and bark comparisons](OAK_SCAFFOLD.md)

![Front-lit oak fork with neutral and authored bark, previous and revised](media/oak-scaffold/fork-comparison.jpg)

The street tree uses 31,112 wood triangles and 10,720 foliage triangles. Four folded photographic spray shapes have a measured median modeled leaf length of 8.9 cm. The comparison below puts the former painted cards back onto the revised branches in the middle column, isolating the canopy change. Rounded outer groups and dark shaded foliage remain visible. [Ordinary street, noon](media/oak-scaffold/street-noon.jpg) · [Ordinary street, overcast](media/oak-scaffold/street-overcast.jpg)

## Replaying the production fleet

The local inspection switch exposes camera and renderer controls. Previously that same switch disabled the close pickup asset. The earlier four-second comparisons therefore matched camera and traffic motion while omitting two high-detail pickup panels. The ordinary one-minute tour already loaded the production fleet. Its 38.2 fps result applies to that earlier street revision.

The station runner now uses ordinary asset loading and distance switching. For every frame it records the panel mesh name, active geometry and triangle count alongside camera matrices and vehicle transforms. The scorer requires the loaded files and all panel selections to match across capture, profiling and pacing and between builds. On a clean public checkout the same path records the available public fleet. Reproducing the owner's screenshots requires the locally installed City Sample assets. [Asset import guide](ASSET_LICENSES.md)

In the fixed wet route, the nearest pickup selected 101,060 paint triangles and 8,616 chrome triangles. The farther pickup kept 4,778 paint triangles and 262 chrome triangles. Those selections stayed constant for all 120 samples. In a separate five-cut control the lead pickup switched to its standard geometry at distance and restored the close panels on returning to the roadside. Ordinary and diagnostic modes fetched the same seven response bodies and selected identical per-panel geometry at every cut. [Both modes, asset hashes and triangle counts](media/station-oak/fleet-parity.json)

The first timed traversal follows an opening-pose warm-up. Before timing the second traversal, the harness runs the entire camera path without collecting timing samples. The second and third passes therefore measure a route already driven in full. The first-traversal table retains first-use costs.

The measurements report browser presentation intervals, active GPU pass time, and the elapsed span from the first pass to the last. A single GPU pass sum excludes idle periods between timestamped passes. The span includes those gaps, and the measured wall-clock frame interval includes browser cadence. CPU render submission can overlap GPU execution. [Submission counts, first-use events and foreground controls](STATION_SUBMISSIONS.md)

## Complete scene at the station

The earlier artwork here uses the corrected production fleet. All 120 camera, vehicle, detail and simulation samples matched the release. The video preserves each native 1920 × 1080 view, with the first 45 frames held at the opening camera as traffic and wind continue. [Side-by-side native drive](https://raw.githubusercontent.com/RobVanProd/project-boita/main/docs/media/station-oak/wet-drive.mp4) · [Opening frame](media/station-oak/wet-frame-0.jpg) · [Walking frame](media/station-oak/wet-frame-83.jpg) · [Vehicle detail by frame](media/station-oak/fleet-detail.json)

| Headless High, 1080p | Prior artwork, production fleet | Revised street |
| --- | ---: | ---: |
| First traversal, mean fps | 28.56 | 26.35 |
| First traversal, p99 / longest interval | 179.4 / 270.5 ms | 183.2 / 283.2 ms |
| Full-route-warmed runs, mean fps | 33.24 / 34.19 | 30.78 / 31.04 |
| Full-route-warmed runs, p95 intervals | 36.3 / 36.3 ms | 33.4 / 33.5 ms |
| Full-route-warmed runs, longest intervals | 36.7 / 36.4 ms | 50.1 / 33.5 ms |
| Median CPU render submission | 27.6 ms | 30.4 ms |
| Median active GPU pass sum | 11.60 ms | 11.93 ms |
| Median first-to-last GPU timestamp span | 31.13 ms | 31.46 ms |

On the revised street, the median per-frame gap between the GPU timestamp span and the sum of its active passes was 19.46 ms. Scheduling and submission can both contribute. The full art update ran at lower mean throughput in this paired headless comparison even though the isolated wind change improved both of its A/B runs. The live scene still misses the 16.67 ms frame budget for 60 fps. [Per-frame wall and CPU times](media/station-oak/frame-times.csv) · [GPU spans and active passes](media/station-oak/gpu-times.csv) · [Complete replay results](media/station-oak/replay-summary.json)

### Foreground presentation and one-minute tour

On the released scene the focused, visible Chrome window and screen both measured 1920 × 1080. The empty-page median callback interval was 16.7 ms in this session. The earlier controlled submission study measured 18.0 ms. The first foreground traversal averaged 27.25 fps with a 283.3 ms maximum interval. Three traversals after the route had been seen averaged 32.02, 33.05 and 32.60 fps, with p95 intervals of 33.4, 33.5 and 33.4 ms. These p95 values slightly exceed the 33.33 ms budget for consistent 30 fps. [Raw foreground intervals](media/station-oak/foreground-times.csv) · [Presentation and cadence receipt](media/station-oak/foreground-summary.json)

The separate ordinary wet tour delivered 2,367 samples in 60.07 s after an 11-second warm-up. It averaged 39.4 fps with a p95 of 33.4 ms, p99 of 50.1 ms, and maximum of 66.6 ms. The previous published tour averaged 38.2 fps with a 36.3 ms p95 and 36.3 ms p99. The route, warm-up and active scene differ from the short station replay. The browser cadence also varied across recording sessions. [Tour samples](media/station-oak/tour-times.csv) · [Timing windows](media/station-oak/tour-summary.json)

## Which optimization shipped

The wind clock and strength for current and previous frames now share render-wide uniform data across the planted vegetation. Native uniform writes fell from 3,945 to 3,645 per frame with the same 1,831 draw submissions. Two independent control/candidate pairs improved from 29.48 to 33.69 fps and from 30.62 to 31.56 fps. In four 1080p frame pairs, two pixels differed by more than two 8-bit levels, and none differed by more than five. These are isolated wind trials on the corrected technical control.

Preparing the nine boat meshes in advance also removed the large first-traversal spike in the experiment. It moved 3.43 s of work into startup. The street retains demand loading for those resources. [Raw draw and write census, pacing, and image comparisons](STATION_SUBMISSIONS.md)

## Ground outside the original strip

The original ten-metre strip retains its dense rooted growth. Across the adjacent 29 m of verge, 1,650 short runners each carry five leaves. Together they add 36,300 authored triangles in four instanced draws before distance thinning. The earlier strip alone used 229,266 triangles across 22 m². The surrounding plants use the same multi-metre growth pattern as the terrain, thin near paving, and break into colonies with exposed soil between them. The placement samples the graded road-bank triangles. Screen-space blade width thins each group as its leaves recede. Individual pennywort leaves have a smaller, variable radius and a scalloped, folded rim. At 1280 × 720 the isolated ground and plant revision added 0.07–0.16 ms to the median sum of active GPU passes across the two cameras and two skies. The open bank beyond the planted margin remains visibly sparse.

[Standing-height ground comparison](media/station-oak/rooted-verge-standing.jpg) · [Elevated ground comparison](media/station-oak/rooted-verge-elevated.jpg) · [Per-view timestamps and geometry counts](media/station-oak/rooted-verge-timings.json)

## Lighting with matched surroundings

For the original tree, the WebGPU field and the Cycles scene now share the exact frozen tree and finite neutral ground. Under backlight, correcting that context moves the trunk error from −46.9% to −38.0%. Six native views, two Cycles seeds and three individually resolved leaves distinguish sky contribution, returned light, and leaf coverage. The remaining errors have different sizes under front light and overcast. [Oak lighting measurements and input hashes](OAK_MATCHED_LIGHT.md)

## What the windshield reflects

In the three-angle study, the near-static scenery probe changed the two oblique views substantially. At 44.8° the sky-only reflected luminance was 0.355 and the street probe returned 0.183. The dark dashboard and gasket transmitted only 0.00191 into the sampled pane. A bright red object crossing the measured mirror ray remained absent from the windshield as the camera moved. This identifies a limitation of the static scenery capture; changing the pane opacity would leave the missing object unresolved. [Camera motion, cabin samples and mirror-ray witness](CABIN_REFLECTIONS.md)

## Verified street build

Street source `f6f7f6e3` produced module `index-iVbt5ZOV.js`, SHA-256 `49198dba47b8ad3d7890ae12d77513948fc2898e3034f7e954f15a70b49c2443`. All 48 combinations of eight cameras and six weather settings rendered at native 1920 × 1080 on AMD RDNA 3. Eleven required vehicle and oak resources loaded in each weather session. These views check regressions across the island. The registered station and neutral-fork pictures above show the change in the tree. [48-view contact sheet](media/station-oak/camera-weather-grid.jpg) · [Per-view checks](media/station-oak/camera-weather.csv) · [Source build on GitHub](https://github.com/RobVanProd/project-boita/actions/runs/46907409885)

## Reproduction

On the workstation, build the street in a separate output directory to retain installed studies. Start Vite's preview against that directory. The tests below require native desktop Chrome. The video additionally uses FFmpeg.

```powershell
$hostUrl = 'http://127.0.0.1:4173'
$study = 'bench/results/oak-station'
node bench/transport/submission-study.mjs $hostUrl "$study/presentation" pace foreground
node bench/transport/fleet-parity.mjs $hostUrl "$study/parity"
foreach ($mode in 'capture','profile','pace') {
  node bench/transport/station-replay.mjs $hostUrl "$study/after/wet" wet $mode
  if ($LASTEXITCODE) { throw "Station replay failed during $mode" }
}
# Repeat the three modes against the technical control into "$study/before/wet".
python bench/transport/station-replay-score.py "$study/before/wet" "$study/after/wet" "$study/review"
node bench/transport/verge-ground.mjs $hostUrl "$study/margin-after" --surroundings noon overcast
# Repeat for the ground control into "$study/margin-before".
python bench/transport/verge-compare.py "$study/margin-before" "$study/margin-after" "$study/margin-review" --surroundings
```

The technical control uses the earlier street artwork and the corrected fleet loading and inspection code. The public checkout can build the app without Fab source files. The local owner-library receipts identify exactly which vehicles were available for this run.
