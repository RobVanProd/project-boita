# Street lighting release checks

The complete street was built from `de902c005480287fb02a686bb0422692728bdd24` in a clean checkout with the local City Sample models and close pickup panels installed. Its 256 m vegetation cells use the same physical reflection donors as the 128 m control. The street includes the regenerated lighting field and prepares the launch in its first render. The hero windshield's nearby reflection experiment has a separate `windshieldReflections=near` switch. The following pictures and pacing runs use the ordinary street settings. [Lighting, optics and donor experiments](STATION_LIGHTING.md)

## Compare the street

![Previous and current wet station and windshield views](media/street-lighting-release/street-comparison.jpg)

Each row uses the same preset, weather, frozen simulation time of 42 seconds, 12 settling frames and native 1920 × 1080 High profile. The previous column is the released `f6f7f6e3` street with the rebuilt oak. These views show the combined result at normal viewing distance. The controlled oak measurements distinguish contributions from sky light and returned diffuse light. [Released oak study](RELEASED_OAK_LIGHT.md)

## Wet street in motion

The four-second comparison keeps each side at native 1920 × 1080. Both builds rendered the same 120 fixed simulation samples. The camera holds for 45 samples while traffic and foliage move, then travels five metres along the sidewalk. All camera and projection matrices, simulation times, 1,200 vehicle transforms and recorded pickup detail selections match frame for frame. The published 3840 × 1080 video plays at 30 samples per second. The separate live runs below measure actual frame delivery. [Watch the before-and-after replay](https://raw.githubusercontent.com/RobVanProd/project-boita/main/docs/media/street-lighting-release/wet-station-replay.mp4) · [Eye positions, per-frame signatures and build fingerprints](media/street-lighting-release/wet-station-replay.json) · [Comparison encoder and registration checks](../bench/transport/station-motion-compare.py)

## Native coverage and timing

![Eight cameras in six weather conditions](media/street-lighting-release/camera-weather-grid.jpg)

All 48 captures passed on hardware WebGPU on AMD RDNA 3. Every weather session loaded the oak cutout atlas, three bark maps, the production field, the City fleet manifest and six City GLBs. All views reported ten City vehicles and six traffic drivers in the scene census. The 12 required file hashes matched at both ends of the matrix. The focused station runner and ordinary headless tour ran in separate Chrome processes with the same build. [Individual camera checks](media/street-lighting-release/camera-weather.csv) · [Raw station and tour frame intervals](media/street-lighting-release/frame-times.csv) · [Build, asset and timing receipt](media/street-lighting-release/receipt.json)

| Final street at 1920 × 1080 High | Sampled intervals | Throughput | p95 interval | p99 interval | Longest interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Foreground station, first traversal | 119 | 34.16 fps | 33.4 ms | 33.5 ms | 33.5 ms |
| Foreground station, three warmed traversals | 119 each | 34.16 / 34.83 / 34.66 fps | 33.4 ms each | 33.5 ms each | 33.6 / 33.5 / 50.0 ms |
| Ordinary wet tour, full 60.085 s | 2,492 | 41.47 fps | 33.4 ms | 33.5 ms | 66.7 ms |
| Heavy tour section, 20.017 s | 629 | 31.42 fps | 33.4 ms | 50.0 ms | 50.2 ms |

The first foreground draw took 29.314 seconds through startup validation, including nine launch meshes. The separate controlled launch experiment isolates the contribution of preparing those meshes. The final ordinary tour still delivered occasional 50–67 ms intervals. The heavy-section calculation selects intervals by their ending timestamp in the half-open 35–55 second route window and sums their actual durations. The same calculation on the preceding release gives 575 intervals over 20.017 s and 28.73 fps, from a separate browser session. [Controlled readiness experiment](LAUNCH_READINESS.md) · [Preceding release tour intervals](media/station-oak/tour-times.csv)

## Local previews and frozen studies

On the capture workstation, port 5185 serves the verified `index-Be8hLgZP.js`, SHA-256 `9fe24f126961805219da951809db719dd4bf96f03341ea28af104e58f1e7a8e9`. Its HTTP asset checks matched the capture preview, including the new field `cc6e1081cbf5a05404f314e82ce9d448775a1e08cd2a631c409ea3bbf554da82`. [Local street preview](http://127.0.0.1:5185/)

The archive preserves all 203 files of the previous preview, including field `a4f5a5b225b5b3cb72ffda8186b3be6b3f4a058c7a15489d7ed94d7ac1872514`. A navigation check followed each of the 13 historical study links on port 5185 to its archived entry point, preserving the query and fragment, and verified the entry scripts against their frozen bytes. Numerical references remain tied to their corresponding study inputs. Reproducing the full local vehicle configuration requires the asset owner's installed fleet. [Archived street and lab pages](http://127.0.0.1:5241/) · [Public build and asset instructions](ASSET_LICENSES.md)
