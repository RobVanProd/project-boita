# Windshield environment and cabin light

The following measurements describe the static-source control. A later test follows the moving City Sample pickup into the hero glass and measures coverage across the pane. [Nearby traffic comparison and native cost](WINDSHIELD_NEAR_FIELD.md)

The cloudy reflection has two measurable contributors. The sampled dashboard and gasket are extremely dark, and the windshield reflects a bright sky filtered with a fixed scenery capture about **20.3 m away**. Stationary scenery changes the reflection substantially. A nearby object newly introduced into the world can be plainly visible along the mirror direction and absent from the pane as the camera moves.

![Street, distant-probe control, roughness control, scene along reflected direction and cabin at three matched poses](media/station/cabin-site.jpg)

| Incidence | Reflected return, production | Distant probe, direct sun retained | Roughness 0.18 control | Transmitted cabin return | Reflected share of measured brightness |
| --- | ---: | ---: | ---: | ---: | ---: |
| 8.0° | 0.03293 | 0.03573 | 0.03643 | 0.02143 | 60.6% |
| 44.8° | 0.18308 | 0.35515 | 2.89499 | 0.00191 | 99.0% |
| 69.4° | 0.02839 | 0.19691 | 0.12342 | 0.00231 | 92.5% |

Values are scene-linear luminance over 130 registered windshield rays per row. The ratio in the final column also depends on the backing's radiance. The measured Fresnel weights remained 7.69%, 9.23% and 26.17%. At 8.0° the primary ray camera sees blue sky. Sky-only and complete reflected returns differ by 8%. At 69.4° the local capture reduces reflected return by 86% relative to the distant-probe control. The visible cloud pattern comes from the incident environment; the glass remains colorless. [Per-angle scene-linear RGB, openings and optical controls](media/station/cabin-site.json)

## Nearby geometry in motion

![World-space red card along the actual reflected direction above, production windshield below, at three camera positions](media/station/cabin-moving-reflector.jpg)

At the middle pose the card changed the raw mirror-ray color from RGB (4.143, 4.270, 4.639) to (1.000, 0.006, 0.002). The centered windshield patch changed from (0.200, 0.207, 0.219) to (0.202, 0.210, 0.221). The pane exhibited no recognizable red card. Its luminance changed by 0.0024 while the actual incident ray changed by 4.053. At the two outer poses the card moved away from the sampled center of the source image. It remains visible toward the image edges. The ordinary vehicle surface therefore misses this dynamic nearby reflection. A recapture or another source of near-field reflection would be needed to represent it geometrically.

Increasing roughness to 0.18 reduces normalized three-pixel luminance contrast from 0.174 to 0.049 at 69.4°. At 44.8° the broader sunward highlight increases both the average return and the normalized contrast (0.109 to 0.138). The three-angle evidence gives no basis for increasing roughness or reducing Fresnel across the pane.

## What the cabin contributes

| Incidence | Measured cabin base color Y | Direct Y | Diffuse indirect Y | Escaping outward rays | Escaping upward rays among upward samples | Exterior field sky visibility |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 8.0° | 0.04260 | 0.00072 | 0.01507 | 30.4% | 32.9% | 74.6% |
| 44.8° | 0.00368 | 0.00000 | 0.00030 | 12.9% | 21.5% | 63.5% |
| 69.4° | 0.00370 | 0.00000 | 0.00039 | 24.2% | 51.6% | 61.3% |

The 8.0° sample mostly sees the driver's trousers. The other samples mostly see dashboard, gasket or adjacent interior geometry. Their low measured base color and small available return help explain the poor cabin visibility. The final three columns distinguish nearby shell geometry from the field interpolated at those positions. The escaping-ray survey uses binary geometry and cosine sampling. Field sky visibility uses its own directional lobes and sky-support weights. The absolute cabin exposure still needs a measured or path-traced interior reference.

## What the controls measure

The test uses the street's Car Concept coupe under its noon sky, at simulation time 42. It retains the production air–glass–air angular weight, the driver, seats, surrounding vehicles and original materials. It reconstructs the visible rays at three viewing angles. The seated driver or a cabin surface must lie behind each accepted pane sample. Black and white pane controls separate the light transmitted from the cabin from light reflected by the glass. [Angular reflectance measurements](VEHICLE_OPTICS.md)

In the environment control, the near-scenery probe is disabled while the distant panorama, direct sunlight and the actual pane remain active. The reflected return includes direct specular light as well as filtered environmental light. The control recomputes its own transmitted-cabin term. A separate camera placed 3.5 cm out from the glass looks back along the geometric mirror direction with the pane hidden. Its central pixels measure what is actually present in that direction. The windshield integrates light over a finite angular footprint, so the direct-ray mean serves as a location and object witness.

A second material control increases only pane roughness from 0.045 to 0.18. The measured contrast is the root mean square luminance difference between adjacent three-pixel sample locations in the isolated reflection. The weights from the unchanged Fresnel calculation remain active in both settings. This measures sharpness in the sampled central patch.

The moving-view test places a 1.20 × 0.90 m red card 2.50 m from the center ray. The card stays fixed in world space. The camera moves across three lateral positions spanning 1.70 m while tracking the pane center. At each pose the card is alternately visible and hidden. The source camera and production windshield record the same world state.

## How the street supplies reflected and incident light

The local scenery capture uses simplified lit proxies for nearby terrain, settlement and vegetation. A separate coverage capture mixes the filtered scenery with the distant sky. The shader projects a reflected ray to the service-yard box and samples from one fixed center at (−36.8, 4.05, −15.0) m. The local cube has 64 samples per face edge before filtering. The surrounding-world capture is refreshed with weather changes. Moving vehicles and the inserted card are absent from its proxy list. The geometry-backed ray camera sees all visible scenery at the actual pane location. [Roadside reflection implementation](../src/atmosphere/roadside-reflections.ts) · [Scene and probe registration](../src/main.ts)

With the pane hidden, the test reads the albedo, direct, indirect diffuse and visibility buffers from the actual cabin pixels. It also casts 96 cosine-weighted outward rays at each of five backing points per camera. The rays test both sides of the opaque car and occupant geometry including other triangles of the same backing mesh. Glazing transmits in this binary geometry test. The survey reports how often a ray leaves the car within 6 m, and how many upward rays escape. Both numbers depend on the local surface normal. Estimating the incident radiance would require weighting each escape direction by its illumination.

The diffuse field was baked with the static environment. Moving cars are receivers. The field sampled inside the cabin consequently describes the surroundings at the vehicle, with no per-car roof or seat occupancy in the bake. Sun shadowing, material occlusion, screen-space effects and the actual incident sky direction affect other lighting terms. Some imported interior materials also carry authored occlusion maps. A binary opening fraction alone cannot calibrate the cabin's luminance. [Diffuse field and material application](../src/atmosphere/irradiance.ts) · [Baked inputs](../scripts/bake-irradiance.ts)

## Reproduce

Build the native diagnostic page into an isolated output directory so the street and optional studies stay available. The capture requires a locally served production build, Chrome WebGPU and Python with Pillow and NumPy. In a second terminal run the capture and score steps.

```powershell
$out = 'bench/results/cabin-site'
node bench/transport/build-automotive-optics.mjs --standalone "$out/build"
node node_modules/vite/bin/vite.js preview --outDir "$out/build" --host 127.0.0.1 --port 5474 --strictPort
```

```powershell
$out = 'bench/results/cabin-site'
node bench/transport/capture-automotive.mjs http://127.0.0.1:5474/index.html "$out/data" site
python bench/transport/score-cabin-site.py "$out/data" "$out/review"
```
