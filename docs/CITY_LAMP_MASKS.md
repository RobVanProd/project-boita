# City Sample vehicle lamps

A following low beam lights most of the coupe's rear in the opening night chase. The minivan also showed green and blue patches where its headlamps and turn indicators should be. These observations come from different parts of the renderer.

## Rear body illumination

The original High night chase was frozen at 42 seconds. Six direct-light controls preserved the camera, weather, exposure, geometry, material values and stochastic phase. Switching off the following low beam reduced the mean linear RGB of the 160 × 42 rear-panel region from (2.290, 2.783, 1.467) to (0.019, 0.033, 0.025). Switching off each of the other three vehicle beams left that region unchanged. Its dominant source is a trailing vehicle with a 12,246 cd peak roughly 22 m away. This identifies the source. Verifying the incident lux and the panel BRDF against measurements on a comparable vehicle remains open. [Spot positions, intensities and fixed-region readbacks](media/city-lamps/direct-source-isolation.json)

## Lamp material

The five locally incorporated City vehicles use the original Epic material's four-channel light mask. Red selects braking, green selects headlamps, blue selects turn indicators and alpha selects running lights. The source graph also supports service-light modes outside this traffic scene. The previous import discarded alpha and displayed the other channel values as emission colours. The new import preserves the channels independently, including RGB where alpha is zero. The runtime samples the masks as linear data. It shades the front headlamps and rear running or brake lamps with their source material's light colours and the car's own state. The turn signal remains off during ordinary cruising. Earlier RGB-only local exports retain valid headlamp and brake masks and the existing red-lens fallback.

The original five RGB atlases and all 1,308 other embedded buffer views compare byte-for-byte across the old and migrated assets. The migration restored 188,601 nonzero running-mask texels across those vehicles. The close pickup shell, bodies, normals, wheel transforms, registrations and PBR maps retain their existing source data. [Per-vehicle colours, checksums and buffer counts](media/city-lamps/asset-audit.json)

## Registered camera test

The optical control and candidate use the same City van, fleet slot 8, frozen at 42 s. Four native 1920 × 1080 High captures compare the street, front and rear at night and the same front view at noon. The emission AOV reads every second pixel of the unjittered native opaque surface pass. The displayed crops include the actual glass, lighting and display transform. The street and close-up cameras have different positions. Each is registered between builds. [Capture harness](../bench/transport/city-lamp-capture.mjs) · [Sampling windows and scoring](../bench/transport/city-lamp-report.py)

![Registered night van front and rear, previous (left) and corrected (right)](media/city-lamps/van-lamps.jpg)

| Van emission region | Registered pixels | Previous linear RGB | Corrected linear RGB |
| --- | ---: | --- | --- |
| Green-dominant front headlamp at night | 1,036 | 0.000, 0.364, 0.000 | 0.426, 0.320, 0.171 |
| Blue-dominant front indicator and marker at night | 431 | 0.000, 0.000, 0.183 | 0.856, 0.642, 0.343 |
| Same headlamp pixels at noon | 1,036 | 0.000, 0.068, 0.000 | <0.001 on all channels |
| Red-emitting rear pixels in the corrected night view | 2,537 | 0.207, 0.000, 0.000 | 1.750, 0.000, 0.000 |

The source van shares some front indicator and running-light areas. These pixels now retain their warm marker light while the indicator channel is inactive. Across all four poses the camera, lens and active spotlight transforms and candela matched exactly. The front and rear comparisons measure emitter appearance and retain the original projected beam distribution. Their colour ratios are from the source material. Absolute emitted luminance and complete lamp optics still lack a matched photometric reference. [Per-pose camera, light and radiance receipt](media/city-lamps/measurements.json)

## Reproduction

On a private checkout with the original Unreal exports, migrate an existing local fleet to a fresh directory:

```powershell
python scripts/upgrade-city-lamp-masks.py public/assets/vehicles/city-sample bench/results/city-lamps/migrated bench/results/city-geometry-check bench/results/city-commercial/raw
python bench/transport/city-lamp-assets.py public/assets/vehicles/city-sample bench/results/city-lamps/migrated bench/results/city-lamps/assets.json
```

New imports through the ordinary vehicle exporter preserve the running mask automatically. Complete local exports include the existing close-pickup GLB and its receipt. Build each fixture from its own fleet directory, then run the registered pair:

```powershell
node bench/transport/city-lamp-capture.mjs http://127.0.0.1:5244 bench/results/city-lamps/previous CONTROL_BUNDLE_SHA256
node bench/transport/city-lamp-capture.mjs http://127.0.0.1:5245 bench/results/city-lamps/current CANDIDATE_BUNDLE_SHA256
python bench/transport/city-lamp-report.py bench/results/city-lamps/previous bench/results/city-lamps/current docs/media/city-lamps
```
