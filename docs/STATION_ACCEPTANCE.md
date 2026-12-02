# Ten-metre street acceptance

The station is the existing stretch of sidewalk, road and verge beside the yellow pickup. An eye-height camera sees the plants against the soil and the pavement in the same frame. The comparisons use the full street, including passing traffic. Private reference screenshots remain in the local review archive.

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
