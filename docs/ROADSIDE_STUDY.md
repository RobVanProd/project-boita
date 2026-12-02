# Ten metres of roadside

A ten-metre strip of BIOTA’s existing coastal road contains a crew-cab pickup, a live oak, a cabbage palm and a sidewalk meeting a planted verge. This study uses that one location to compare changes in geometry, material response and light. All images below are renders of BIOTA.

## Changes in the street build

The yellow pickup uses Epic’s original high-detail paint and chrome geometry when the camera approaches within 29 m. It returns to the conventional mesh beyond 36 m. The gap between the thresholds prevents rapid switching near the boundary. The high-detail paint and chrome geometry downloads once (4.58 MB) and shares the vehicle’s existing materials. Each visible pickup that selects the close panels draws 104,636 additional triangles. In these matched noon crops, follow the badge just below the tailgate latch and the reflection over the rear wheel arch.

![Same pickup before and after the close paint and chrome panels, at the same camera and exposure](media/roadside/pickup-panels.jpg)

The oak’s original textured sprigs had a median gap of 1.02 m between their stems and the nearest bark triangle. New tapered forks join all 670 stems to wood. The measured gap is now at most 4.2 mm. The stem bases and their branch ends bend together in the wind. This change applies to the oak at the study site.

![Original and revised oak silhouettes with matched crown detail beneath each image](media/roadside/oak-branches.jpg)

At the sidewalk edge, small pockets of scanned decaying leaves follow the height of the actual concrete and soil. Within the first 20 cm of each surface, the deposits cover 9.55% of the concrete and 34.06% of the turf. The centre of the walking path stays clear.

![Same sidewalk edge without and with deposited leaves, showing the discontinuous band at the verge](media/roadside/verge.jpg)

The renderer also refreshes temporal antialiasing history after a camera cut while preserving the GPU textures used by subsequent rendering passes. The release checks exercised changes between eight camera positions across six weather conditions.

## Vehicle alternatives in the lab

The lab places four vehicle configurations at the same axle-centre position under noon, sunset, overcast and wet skies. The top row shows the two versions of the City Sample crew cab. The lower row shows the Switchboard single-cab pickup and four-door sedan. The single cab shortens the silhouette to 4.29 m. The 4.93 m sedan introduces a lower roof and a separate trunk. Both retain their source finishes and four material assignments. Their wet-road reflections use the selected vehicle geometry.

![Four same-camera noon renders of the standard and detailed City pickup, Switchboard pickup and Switchboard sedan](media/roadside/vehicle-lab.jpg)

The Switchboard pickup has 58,740 triangles and the sedan has 129,893. Each has one authored level of detail. They remain lab options while the street fleet uses City Sample where installed. Reproducing the pictured vehicles requires separately obtained Fab assets. [City Sample Vehicles](https://www.fab.com/listings/2909157b-ddfa-4cef-a925-69dc2467021f) · [Vehicle Variety Pack](https://www.fab.com/listings/dc1ada50-2523-44b1-b0e2-a72d14076fb4) · [Vehicle Variety Pack Volume 2](https://www.fab.com/listings/591e3b3f-9d49-4cd2-8e28-d471c1a10cab)

![Wet pavement before and after the two lab vehicles were registered for reflections](media/roadside/wet-reflection-comparison.jpg)

## Light transport against Cycles

The four-weather comparison uses an earlier frozen version of the station with the standard pickup and original oak. WebGPU and Cycles share the primary geometry, texture inputs, lens, sun and sky. Each native view settled for 64 frames. Cycles averaged two independent 128-sample renders at eight bounces. Each displayed pair uses the same exposure and display transform. Measurements use scene-linear radiance before exposure.

![WebGPU and Cycles views of the cutaway station at noon, sunset, overcast and wet](media/roadside/webgpu-cycles.png)

The cutaway removes scenery that can still block light or appear in reflections. A second noon test restored 7.49 million surrounding triangles for secondary rays while keeping the calibration targets and camera fixed. WebGPU’s mean luminance on the 18% diffuse sphere was 17.6% below this wider Cycles reference. On the chrome sphere it was 17.5% above. The opposite signs make a single exposure adjustment a poor correction for both materials.

## Transmitted skylight on individual oak leaves

![Original crown on the left and individually oriented scanned leaves on the right at the same camera and wind phase](media/roadside/oak-blades.jpg)

In a separate lab specimen, 281,400 individually oriented photographed blades replace the oak’s leaf cards. An optional shader samples the sky behind each blade, accounts for local obstruction and bounced light, and transmits part of that light through the blade. A close view and a street overview were each rendered under noon, sunset, overcast and wet skies. All eight pairs kept the camera, exposure, wind pose and geometry fixed. Adding transmitted skylight brightened the visible leaf pixels in every pair. In the close view, mean scene-linear leaf luminance rose 26% at noon and 102% under overcast skies.

![Matched overcast oak crop showing the same leaf blades before and after adding transmitted skylight](media/roadside/oak-skylight.jpg)

The Cycles study above used the earlier oak’s broadleaf cards, which have different orientations and coverage. The comparison pictured here measures the change within WebGPU. Absolute brightness of the photographed blades still needs a Cycles render of that specimen.

## Performance and reproduction

On an RX 7800 XT, all 48 high-quality WebGPU camera and weather combinations rendered at 1920 × 1080. The unrecorded wet tour delivered 2,251 frames in 60.108 seconds, averaging 37.5 fps. Its 95th-percentile frame interval was 36.3 ms and its longest interval was 54.4 ms. Five additional paired driving recordings covered noon, sunset, overcast, wet and night. The clip follows the noon tour in the released street build. [Watch the 7.9-second drive (MP4, 1.37 MB)](media/roadside/noon-drive.mp4)

The paired clips show the preceding and updated BIOTA street side by side on the same drive. The recording cadence varies. Use the unrecorded tour above to assess frame delivery. [Noon](media/roadside/road-noon-comparison.mp4) · [Sunset](media/roadside/road-sunset-comparison.mp4) · [Overcast](media/roadside/road-overcast-comparison.mp4) · [Wet](media/roadside/road-wet-comparison.mp4) · [Night](media/roadside/road-night-comparison.mp4)

At the fixed 1280 × 720 roadside camera, median summed GPU pass times ranged from 7.73 to 8.32 ms across four skies. The preceding build measured 6.68 to 7.01 ms in earlier sessions on the same machine. These figures cover the combined changes. A separate harbor camera also became slower, which limits attribution to the pickup or oak. [Machine-readable measurements](media/roadside/measurements.json)

The lab defines the camera poses and the materials for the diffuse sphere, chrome sphere and twelve-patch reflectance chart in source. The capture harness exports the actual station for Cycles. The transport guide includes the build, capture and render commands. [Lab scene](../bench/transport/lab.ts) · [Capture harness](../bench/transport/capture.mjs) · [Reproduction guide](../bench/transport/README.md)

### Rebuilding the irradiance field

The distributed field is the one used for the published comparisons. It was baked before the roadside oak's branches were revised. To evaluate a fresh bake from the current geometry, write it to a separate directory.

```sh
node --import tsx scripts/bake-irradiance.ts bench/results/current-lighting
```

The original bake used 1,857,666 source triangles. Rebuilding with the revised tree uses 1,891,575 and changes coefficients at 4,607 of 53,157 probe positions. The images and frame timings above refer to the distributed field. [Bake source](../scripts/bake-irradiance.ts) · [Distributed field provenance](../public/assets/lighting/provenance.json)
