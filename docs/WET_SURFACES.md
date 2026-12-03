# Rain on the roadside verge

On the frozen V2 street, the pale strip beside the sidewalk came from the wet ground between the grass blades. Rain darkened its scanned base color but also smoothed the underlying turf and soil toward a roughness of 0.26. At this grazing angle the bright wet sky then contributed more radiance than the darkening removed.

![Matched street, verge detail, moisture, roughness and reflected radiance under one sky and camera](media/roadside/wet-verge.jpg)

## Measurement

The camera and projection, 42-second scene time, wet sky, daylight, 0.8 wind and exposure 1 were held fixed. The controls set surface moisture to 0 or 0.85 under that same sky. Both use the high WebGPU profile at 640 × 360. Each display image follows 20 settled frames. The material buffers use the unjittered inspection camera with the same lens, positions and cutout geometry.

The near-verge region uses the leftmost 200 columns below row 181, restricted to samples whose nearest opaque material is the photographed terrain. The 9,538 qualifying samples include 1,958 turf-rich samples with soil fraction below 0.35 and 2,410 soil-rich samples above 0.65. Road and paint samples are below row 200. Colors and reflections in the table are scene-linear luminance. The reflected-environment channel contains the indirect specular contribution of the material, including local environmental return on surfaces that receive it. The moisture mask records the multiplier inside the receiver's shader. Transparent blended gravel is present in the display image and excluded from the opaque material buffers.

| Near-verge terrain under the wet sky | Dry surface | Previous wet surface | Revised wet surface |
| --- | ---: | ---: | ---: |
| Mean shader moisture | 0.000 | 0.535 | 0.535 |
| Mean base-color luminance | 0.1304 | 0.1047 | 0.1047 |
| Mean perceptual roughness | 0.790 | 0.507 | 0.717 |
| Mean world-normal vertical component | 0.99858 | 0.99878 | 0.99862 |
| Mean reflected-environment luminance | 0.0276 | 0.0949 | 0.0385 |
| Mean opaque luminance | 0.1202 | 0.1636 | 0.1126 |

The revision reduced the wet verge's reflected radiance by 59.4% in this view. All six dry AOVs were bit-identical at all 230,400 pixels. Wet asphalt, opaque road paint, vertical grass blades and concrete retained the same measured mean material and lighting values.

### Single-response controls

The following values use the earlier wet shader. Each control kept every other material and the wet sky active. The terrain has a continuous soil/turf blend, so turning off either contribution affects part of each terrain pixel.

| Response disabled | Receiver | Wet reflected luminance | Control reflected luminance |
| --- | --- | ---: | ---: |
| Asphalt film | 40,722 asphalt samples | 0.0535 | 0.0182 |
| Compact soil moisture | 2,410 soil-rich samples | 0.1086 | 0.0416 |
| Turf moisture | 1,958 turf-rich samples | 0.0919 | 0.0408 |
| Turf moisture | 10,839 photographed blade samples | 0.0078 | 0.0078 |
| Road paint | 1,612 marking samples | 0.0197 | 0.0197 |
| Ponded water | Visible ponded-water receivers | 0 samples | 0 samples |

The road markings have a dry textured finish in both weather states. The current street carries a spatial asphalt film and has no separate standing-water surface. The paint and ponded-water controls therefore repeat the wet state. Their opaque beauty buffers matched the wet baseline pixel for pixel.

## Station replay opening

The same check was repeated from the opening of the locked replay, with eye position (−32.1, 4.32, −30.6) m, target (−31.6, 3.18, −20.1) m, 43° vertical field of view and scene time 42 s. These are 640 × 360 stills with the replay's 16:9 projection. The two test builds used the same frozen street geometry from commit `851d91f8`. The material experiment was isolated from the concurrent groundcover change. [Replay definition](../bench/transport/station-replay.json)

![Opening pose of the station replay with dry surfaces, the previous wet shader and the revised wet shader](media/roadside/wet-station.jpg)

| Frame-specific regression check | V2 | Replay opening |
| --- | ---: | ---: |
| Foreground terrain samples | 9,538 | 12,525 |
| Dry opaque luminance | 0.1202 | 0.1138 |
| Wet opaque luminance, previous → revised | 0.1636 → 0.1126 | 0.1458 → 0.1044 |
| Dry reflected-environment luminance | 0.0276 | 0.0239 |
| Wet reflected-environment luminance, previous → revised | 0.0949 → 0.0385 | 0.0784 → 0.0322 |
| Changed dry samples across all six raw buffers | 0 | 0 |

Both views pass the regression check for this pale-verge defect. The revised rainy ground is darker than its dry counterpart under identical lighting, while the wet ground still reflects more light than the dry ground. These comparisons cover two specified views of porous ground under the wet sky. An offline measured reflectance reference for this soil and grass mixture remains unavailable.

## Material change

The underlying turf and soil retain their photographed roughness under rain. At full absorption the shader targets 92% of dry roughness on turf and 76% on exposed soil, blended using the existing site coverage. These are empirical settings for this scene. Open shore continues to approach the previous water-film roughness. Inland moisture also preserves more of the captured normal relief. The color response, deposited material, capture exposure and asphalt shader use the same inputs in both builds.

## Reproducing the measurements

Start these two local study builds in separate shells from the same project revision. The first selects the earlier wet-land response. Both apply the same measurement hooks at build time. The private City Sample fleet was installed for the recorded scene.

```sh
node bench/wet-surfaces/serve.mjs bench/results/wet-surfaces/baseline 5384 --legacy-land
node bench/wet-surfaces/serve.mjs bench/results/wet-surfaces/candidate 5386
```

Capture one native Chrome session at a time, then generate the comparison and measurements using Python, Pillow and NumPy.

```sh
node bench/wet-surfaces/capture.mjs http://127.0.0.1:5384 bench/results/wet-surfaces/control
node bench/wet-surfaces/capture.mjs http://127.0.0.1:5386 bench/results/wet-surfaces/revised
node bench/wet-surfaces/capture.mjs http://127.0.0.1:5384 bench/results/wet-surfaces/station-control --station dry wet
node bench/wet-surfaces/capture.mjs http://127.0.0.1:5386 bench/results/wet-surfaces/station-revised --station dry wet
python bench/wet-surfaces/measure.py bench/results/wet-surfaces/control bench/results/wet-surfaces/revised docs/media/roadside --station bench/results/wet-surfaces/station-control bench/results/wet-surfaces/station-revised
```

Each state writes six gzip-compressed little-endian Float32 RGBA rasters in top-down row order and a display image. The GPU targets use RGBA16F before readback. Camera matrices and bundle SHA-256 values accompany each capture. [Per-material values and camera records](media/roadside/wet-surface-values.json)

## Drainage on the poured curb

The road and the curb share the same 2.676 m pavement height. Rain darkens the porous concrete on its cap and street-facing wall. The horizontal cap retains the original surface film. On the vertical wall, the shader preserves more of the scanned roughness and relief as water drains. The lower face keeps a stronger film within the first 90 mm above the gutter. The retention factors are authored estimates.

![Native-scale crops of the wet curb at two street positions, before and after the drainage change](media/roadside/curb-drainage.jpg)

Both 1280 × 720 High WebGPU captures used the same partly cloudy wet sky, 0.85 world wetness, exposure 1, wind 0.8 and frozen time 42 s. The 49° camera faced down the curb at street coordinate z = −19 m, then faced the other direction at z = +17 m. The opaque sample masks select the actual curb by geometric normal, world position and height. The first row shows the station and the second shows the opposite street view. The wet face reads slightly more diffuse at eye height.

| Region | Station mean roughness, previous → revised | Opposite view mean roughness, previous → revised |
| --- | ---: | ---: |
| Upper face | 0.503 → 0.734 | 0.477 → 0.729 |
| Lower face | 0.472 → 0.642 | 0.446 → 0.631 |
| Cap | 0.506 → 0.506 | 0.481 → 0.481 |
| Walk | 0.501 → 0.501 | 0.490 → 0.490 |
| Asphalt | 0.455 → 0.455 | 0.448 → 0.448 |

Across 6,337 and 6,119 upper-face pixels, the difference between the 90th percentile and median reflected-environment luminance decreased by 30% and 51%. Mean reflected luminance rose as the lobe broadened. Both wet captures contained identical per-pixel base-color luminance for all five regions. The wet cap, walk and asphalt retained identical roughness, reflected luminance and opaque luminance. With concrete moisture set to zero, all four measured channels matched pixel for pixel in all five regions at both locations. Frame times and optical agreement with a measured wet concrete sample were outside this comparison. [Camera and per-region native receipts](media/roadside/curb-drainage.json)
