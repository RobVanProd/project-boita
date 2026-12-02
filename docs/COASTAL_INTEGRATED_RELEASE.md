# Coastal street, service yard and launch

These 48 native views cover the integrated coastal world on the normal High render profile. The coast cameras show the closed boat hull, shaped outboard and sewn canvas over the launch. The street cameras cover the vehicle cabin, planted roadside and painted service yard. The shaded geometry and temporal foliage resolve are active across all six weather conditions. [Launch geometry](LAUNCH_EQUIPMENT.md) · [Foliage resolve](FOLIAGE_TEMPORAL_RESOLVE.md) · [Cabin lighting](DRIVER_CABIN_LIGHT.md)

![Eight coastal cameras across noon, sunset, dusk, night, overcast and wet conditions](media/coastal-integrated/overview.jpg)

## Full-resolution captures

Select a condition to inspect the corresponding 1920 × 1080 frame. The published WebP images retain the native raster dimensions. The local capture directory contains the original lossless PNG files. In the night overhead view, the lit launch covers a small portion of the dark water. About 1.5% of that full-resolution frame exceeds 30 of 255 luminance levels.

| Camera | Noon | Sunset | Dusk | Night | Overcast | Wet |
| --- | --- | --- | --- | --- | --- | --- |
| V0 · Coast road | [Noon](media/coastal-integrated/V0-noon.webp) | [Sunset](media/coastal-integrated/V0-sunset.webp) | [Dusk](media/coastal-integrated/V0-dusk.webp) | [Night](media/coastal-integrated/V0-night.webp) | [Overcast](media/coastal-integrated/V0-overcast.webp) | [Wet](media/coastal-integrated/V0-wet.webp) |
| V1 · Road and service lot | [Noon](media/coastal-integrated/V1-noon.webp) | [Sunset](media/coastal-integrated/V1-sunset.webp) | [Dusk](media/coastal-integrated/V1-dusk.webp) | [Night](media/coastal-integrated/V1-night.webp) | [Overcast](media/coastal-integrated/V1-overcast.webp) | [Wet](media/coastal-integrated/V1-wet.webp) |
| V2 · Pedestrian roadside | [Noon](media/coastal-integrated/V2-noon.webp) | [Sunset](media/coastal-integrated/V2-sunset.webp) | [Dusk](media/coastal-integrated/V2-dusk.webp) | [Night](media/coastal-integrated/V2-night.webp) | [Overcast](media/coastal-integrated/V2-overcast.webp) | [Wet](media/coastal-integrated/V2-wet.webp) |
| V3 · Coastal horizon | [Noon](media/coastal-integrated/V3-noon.webp) | [Sunset](media/coastal-integrated/V3-sunset.webp) | [Dusk](media/coastal-integrated/V3-dusk.webp) | [Night](media/coastal-integrated/V3-night.webp) | [Overcast](media/coastal-integrated/V3-overcast.webp) | [Wet](media/coastal-integrated/V3-wet.webp) |
| V4 · Boat and coastal water | [Noon](media/coastal-integrated/V4-noon.webp) | [Sunset](media/coastal-integrated/V4-sunset.webp) | [Dusk](media/coastal-integrated/V4-dusk.webp) | [Night](media/coastal-integrated/V4-night.webp) | [Overcast](media/coastal-integrated/V4-overcast.webp) | [Wet](media/coastal-integrated/V4-wet.webp) |
| V5 · Vehicle cabin | [Noon](media/coastal-integrated/V5-noon.webp) | [Sunset](media/coastal-integrated/V5-sunset.webp) | [Dusk](media/coastal-integrated/V5-dusk.webp) | [Night](media/coastal-integrated/V5-night.webp) | [Overcast](media/coastal-integrated/V5-overcast.webp) | [Wet](media/coastal-integrated/V5-wet.webp) |
| V6 · Continuous review route | [Noon](media/coastal-integrated/V6-noon.webp) | [Sunset](media/coastal-integrated/V6-sunset.webp) | [Dusk](media/coastal-integrated/V6-dusk.webp) | [Night](media/coastal-integrated/V6-night.webp) | [Overcast](media/coastal-integrated/V6-overcast.webp) | [Wet](media/coastal-integrated/V6-wet.webp) |
| V7 · Through the windshield | [Noon](media/coastal-integrated/V7-noon.webp) | [Sunset](media/coastal-integrated/V7-sunset.webp) | [Dusk](media/coastal-integrated/V7-dusk.webp) | [Night](media/coastal-integrated/V7-night.webp) | [Overcast](media/coastal-integrated/V7-overcast.webp) | [Wet](media/coastal-integrated/V7-wet.webp) |

## Capture and release

The installed build came from the clean source revision `e1dbb000fc98795ec17a45634d611a82b6507f23`. The capture fixed the simulation at 42 seconds and waited 12 display frames after switching cameras. Ten registered reference views received another 52 frames. The six-weather run completed in 5 minutes 31 seconds. Each fresh weather session loaded the five licensed City Sample model families, close pickup geometry, irradiance field, oak material, service yard and workshop roof textures. Runtime diagnostics identified ten fleet placements and six traffic drivers in the scene. [Build and input hashes](media/coastal-integrated/build.json) · [PNG and WebP fingerprints](media/coastal-integrated/frames.csv)

The workstation preview and the independently served candidate returned identical JavaScript bytes. The 13 historical study links on port 5185 preserve their query strings and fragments when opening their archived pages on port 5241. The archive retains the original materials and field alongside the study scripts. [Local street](http://127.0.0.1:5185/) · [Archived studies](http://127.0.0.1:5241/) · [Preview verification](media/coastal-integrated/deployment.json)

These frozen captures verify that the scene renders at each camera on the AMD RDNA 3 adapter. Motion and frame pacing have separate hardware measurements. The existing launch and street studies retain their own matched cameras and source hashes. [Interactive performance](INTERACTIVE_PERFORMANCE.md) · [Launch study](LAUNCH_READINESS.md)

## Reproduction

Build the street in a clean checkout of the production revision and start its preview. Run the capture and gallery tools from the checkout containing this report. For the captured fleet configuration, install the locally held Fab vehicles and close pickup following the project asset guide. Other installations can use the ordinary public fallback vehicles. The gallery verification checks the installed fleet counts. [Asset preparation](ASSET_LICENSES.md)

Run the following PowerShell commands from the repository root with Chrome hardware WebGPU, Node.js and Python with Pillow available. The final command creates the full-resolution public gallery from the native files. The output stays under the ignored results directory.

```powershell
$base = 'http://127.0.0.1:4173'
$out = 'bench/results/coastal-matrix'
$build = Get-Content -Raw docs/media/coastal-integrated/build.json | ConvertFrom-Json
$env:BIOTA_REQUIRED_ASSETS = $build.assetSha256.PSObject.Properties.Name -join ','
node bench/transport/camera-matrix.mjs $base "$out/matrix" "$out/references" $build.bundle.sha256
python bench/transport/camera_gallery.py "$out/matrix" "$out/references" "$out/gallery"
python bench/transport/coastal-release-gallery.py $out "$out/published" --commit $build.sourceCommit --sha256 $build.bundle.sha256
```
