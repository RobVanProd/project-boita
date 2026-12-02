# Ten-metre street acceptance

This archived replay omitted the original near pickup panels because its inspection flag also disabled close geometry. The updated benchmark records the production panel selection on every frame. The full-minute tour in this report used ordinary asset loading. [Corrected station study](STATION_OAK.md)

The station is the existing stretch of sidewalk, road and verge beside the yellow pickup. An eye-height camera sees the plants against the soil and the pavement in the same frame. The comparisons use the full street, including passing traffic. Private reference screenshots remain in the local review archive.

## Compare the released build

The left panel shows the previous street and the right panel shows the current release. Look along the near edge of the sidewalk while the camera is still, then follow the same patch as the camera moves. The new runners cover part of the formerly pale ground. Beyond the ten-metre strip the bank is still visibly sparse.

![The same street, vehicles and simulation instant before and after the revision](media/station/wet-frame-83.jpg)

The four-second video preserves all 120 samples and the original 1920 × 1080 resolution of each panel. The first 1.5 seconds hold the camera still while traffic and wind advance. The previous and released builds matched on every measured camera matrix, vehicle transform and simulation instant. [Native side-by-side MP4](https://raw.githubusercontent.com/RobVanProd/project-boita/main/docs/media/station/wet-drive.mp4) · [Opening frame](media/station/wet-frame-0.jpg) · [Noon and overcast standing views](media/verge/rooted-verge-standing.jpg) · [Close views](media/verge/rooted-verge-close.jpg)

## Frame pacing and cost

The RX 7800 XT ran three warmed passes of the fixed wet route on the High profile at 1920 × 1080 in Chrome WebGPU. The wall-clock statistics pool 357 intervals per build. Each run omits its first interval. GPU timestamps and CPU pass attribution come from a separate run through the identical transforms.

| Measurement | Previous street | Released street |
| --- | ---: | ---: |
| Frame interval, median | 36.1 ms | 35.8 ms |
| Frame interval, 95th percentile | 36.7 ms | 36.3 ms |
| Frame interval, 99th percentile | 106.7 ms | 90.5 ms |
| Longest interval | 287.4 ms | 282.4 ms |
| CPU world update, median | 1.7 ms | 1.7 ms |
| CPU render submission, median | 29.1 ms | 27.9 ms |
| GPU pass duration sum, median | 11.21 ms | 11.47 ms |
| FPS in successive paced runs | 27.18 / 29.57 / 30.82 | 28.24 / 33.44 / 33.19 |

The released GPU spends 5.56 ms per frame on the principal scene pass, 2.88 ms across the three shadow cascades, 2.22 ms on screen-space indirect light and 0.32 ms on moving traffic reflections. Mean CPU submission times were 14.16 ms on the principal scene pass and 11.78 ms on the cascades. The 60 fps target allows 16.67 ms for the complete frame. This replay exceeds it and shows long stalls. The paired runs show a median GPU increase of 0.26 ms across all station changes. Run-to-run variation prevents a claim of improved pacing. An isolated parked-wheel batching trial produced no repeatable gain. [Frame intervals and CPU samples](media/station/frame-times.csv) · [Per-frame GPU measurements](media/station/gpu-times.csv) · [Pass means, percentiles and sampled CPU functions](media/station/replay-summary.json) · [Batching experiment](STATION_PROFILE.md)

## Sustained interactive drive

The ordinary application also drove the full wet tour for 60.0 seconds after an 11-second warm-up, with no screen capture or GPU instrumentation. The released build delivered 2,292 frames at 38.2 fps. Its 95th-percentile interval was 36.3 ms, its 99th was 36.3 ms, and its longest was 54.3 ms. The earlier release averaged 37.5 fps on this test with a 36.3 ms 95th percentile. The tour traverses more of the island than the four-second station replay. Each result describes its own route and measurement method. [Both tours' raw frame times](media/station/sustained-times.csv) · [Five-second timing breakdowns](media/station/sustained-summary.json) · [Tour runner](../bench/transport/sustained-world.mjs)

## Release checks

Source revision `5b832aae` produced street module `index-0gZ7htb4.js`, SHA-256 `cbe24d3aedd99539e9586ce719a8ed6fe679ce429bcc80b61c668feb23efc642`. All eight cameras across all six weather settings loaded five City Sample models, ten vehicles and six traffic drivers on native AMD RDNA 3. The published source builds with the public fallback fleet. Reproducing the vehicle views requires the licensed local assets. [48-view contact sheet](media/station/camera-weather-grid.jpg) · [Per-view release checks](media/station/camera-weather.csv) · [Source and build checks](https://github.com/RobVanProd/project-boita/actions/runs/46841010621) · [Asset and import guide](ASSET_LICENSES.md)

## Fixed replay

The stored recipe locks a 43° vertical lens, native 1920 × 1080 output and simulation time starting at 42 seconds. The camera stays still for the first 45 of 120 frames while wind and traffic continue. It then moves five metres along the sidewalk. The capture writes each frame to the encoder in order at 30 samples per simulation second. Playback rate is specified by the recipe. Interactive throughput is measured on separate warmed runs. [Camera and time recipe](../bench/transport/station-replay.json)

The capture runner records each camera matrix, unjittered projection, simulation time and the transforms of the tracked street vehicles. It fixes the temporal jitter and SSGI sampling phase before settling. The scorer requires identical measured transforms and weather settings for both builds before it calculates differences. The instrumented run measures GPU pass time and CPU submission. The pacing run plays three consecutive trajectories without readback or recording.

With Chrome, FFmpeg, Python and Pillow installed, run the following against each local production preview, first into `work/before` and then into `work/after`. The example writes generated files under the ignored benchmark directory.

```powershell
$preview = 'http://127.0.0.1:4173'
$work = 'bench/results/station-pass'
foreach ($mode in 'capture','profile','pace') {
  node bench/transport/station-replay.mjs $preview "$work/before/wet" wet $mode
  if ($LASTEXITCODE) { throw "Replay failed in $mode" }
}
# Repeat the three commands with the candidate preview and "$work/after/wet".
python bench/transport/station-replay-score.py "$work/before/wet" "$work/after/wet" "$work/review"
```

## Visual review

| Question | View and control | Acceptance evidence |
| --- | --- | --- |
| Does low growth form a rooted mat with interruptions for soil, shade and wear? | Judge the one-square-metre patch first, then the ten-metre bank from standing height and close up under noon and overcast skies. | Compare contact, clump coverage and visible ground between fixed frames. |
| Does rain preserve the distinction between pavement and planted soil? | Hold the wet sky and exposure fixed. Compare individual moisture, roughness, normal and reflected-light controls. | Compare foreground pixels of each material class, including an exact dry control. |
| Does a brighter crown or trunk agree with the light at that location? | Compare original and neutral bark against separate Cycles renders with the same geometry and skies. | Review the close, middle and whole-crown views as well as the continuous orbit. |
| Does the windshield's reflection follow viewing angle? | Keep the pane and cabin fixed. Measure incident-angle response at three viewpoints. Sweep neutral strip lights across the pickup in a separate studio view. | Inspect transmitted and reflected contributions, duplicate intersections and panel continuity. |
| Does an improvement survive motion at the measured cost? | Use the same native replay for both builds. Inspect the stationary and travelling segments. | Review complete frame times, percentiles and timed passes independently of the encoded video. |

The native tests cover reproducibility and performance. The wide street frames and motion clips are the material for an independent visual judgement.

## What changed on the street

| Surface or light | Evidence and remaining error |
| --- | --- |
| Verge | Interlocking runners and short blades cover 52% of the measured square metre. The bank thins next to the sidewalk. The broad pennywort leaves still repeat, and the ground outside the planted strip stays sparse. [Standing and close comparisons, noon and overcast](ROOTED_VERGE.md) |
| Wet ground | At the fixed replay opening the former shader made porous ground brighter when wet. Preserving its roughness cut reflected-environment luminance by 58.9%. The dry control matched in every pixel of six diagnostic images. Asphalt and painted markings retain their distinct responses. This section contains no separately modeled standing-water depression. [Material controls and readings](WET_SURFACES.md) |
| Windshield and paint | At 69.4° the windshield reflection fell from 28.20% to 26.17%, within 0.03 percentage points of the calculated clear sheet. Three poses of a separate pickup show the strip lights following the body curvature. [Glazing, cabin and paint controls](VEHICLE_OPTICS.md) |
| Oak | Backlit wood on the optional photographed oak is 46.9% darker than the Cycles reference across 7,849 wood pixels. The measured albedos agree. Disabling screen-space AO closes about 7% of the gap. The comparison retains different surrounding geometry in secondary light paths, and both renders reveal angular branch junctions. [Cycles controls and native orbit](OAK_VALIDATION.md) |

![The same wet-overcast roadside section before and after the verge revision](media/verge/wet-overcast-verge.jpg)

The wet-overcast stills use an overcast light field and 0.85 surface moisture on soil, road and sidewalk. The separate moving-vehicle mirrored reflection pass activates in the street's wet preset. The matched motion comparison uses that preset with its partly cloudy sky. [Full-station noon image at 1920 × 1080](media/verge/whole-station-noon-1080.jpg)

## Sunset alignment

The registered sun center in the supplied sunset reference falls at 39.17% of the image width and 23.70% of its height. The BIOTA capture matches that sun position and the reference car's 25.5% image width. It uses the authored 4.66° sunset and an assumed 43° vertical lens. The fit places the camera 3.63 m above the vehicle root. The simulated horizon lies at 34.4% of image height versus roughly 40% estimated in the reference. The original lens, exposure, and cloud radiance are unknown. This control can compare composition and the direction of the highlight. It cannot establish an indirect-lighting error from the photograph. [BIOTA sunset frame](media/station/sunset-aligned.jpg) · [Fitted camera and scene settings](media/station/sunset-aligned.json)
