# Rooted vegetation on the upper beach

Railroad vines now spread between the stands of dune grass in the ordinary dock approach. Stems run along the existing sand triangles. The alternating leaves have rounded lobes and a notch near the tip. Crews and vehicles use their original paths, and the worn beach access retains its clearance. The plant geometry and pigment are original. The botanical reference describes the form and sandy habitat of railroad vine. [University of Florida field description](https://ask.ifas.ufl.edu/publication/EP587)

The matched capture below used the ordinary **1920 × 1080 High WebGPU** scene on the RX 7800 XT, with the same production fleet, weather, camera, projection, exposure, simulation time and saved lighting field. The initial vine study was `b0ffe42`. The camera shows low leaves taking over some grass clumps while leaving open sand around the runners. The independent review found the connected growth more credible and identified repeated blade shapes and weak contact cues in the nearest foliage. The measured controls cover this wet dock view, the ordinary wet road and the registered sunset coast. [Camera and image fingerprints](media/dune-vines/native-pair.json) · [Full control receipt](media/dune-vines/stock-holdouts.json.gz) · [Partial vine receipt](media/dune-vines/vines-first-holdouts.json.gz)

![Matched wet boardwalk view in the ordinary 1080p scene. The first vine study adds broad leaves and runners among the dune grasses.](media/dune-vines/dune-vines-wet.jpg)

## Refined plants and their supporting surface

The follow-up bends the taller grass blades over three cross-sections and twists their edges. It keeps the original **30 triangles per grass clump**. Trailing leaves gain a subtle pigment pattern with a midrib and branching veins. The runtime atlas and the diffuse bake agree on its linear encoding.

| Authored measurement | Value |
| --- | ---: |
| Rooted nodes seated on rendered terrain | 1,815 |
| One-metre squares with a vine node | 386 |
| Plan-view leaf area before overlap | 10.04 m² |
| Dune-grass clumps replaced | 1,064 |
| Additional mesh cells | 10 |
| Net triangle change before terrain-distance thinning | +45,732 |

The root test uses the current tessellated terrain and checks stem clearance, protected access, valid winding and finite geometry. The refined asset also ran in a native WebGPU scene with the actual dune triangles, the project's leaf shader, wind and scanned sand. The fixed camera recorded both wind phases. The independent review saw a gentler bend in this component. Some blades still read as flat ribbons, and the nearest vine leaves need contact shading checked in the ordinary scene. The component uses simplified lighting and scenery. [Geometry census](media/dune-vines/geometry.json) · [Adapter and wind-frame fingerprints](media/dune-vines/component.json) · [Refined component still](media/dune-vines/refined-component.jpg)

## Lighting and release status

The new production-format BIR2 field includes the actual 77,652 vine triangles and the authored pigment checksum. It changes 69,813 of 7,335,674 decoded bytes. Terrain deposit weights, scanned input files, rooted bank, station oak, tidal-stone inputs and the probe domain match the previous bake. The full candidate built as `c7eb996` with entry SHA-256 `ded832bc81c654aeeb3169b9d77bb1c289e706bc9f48f68d7367a7c3a8e69223`. Its served BIR2 bytes matched the rebake. [Bake and geometry fingerprints](media/dune-vines/lighting.json) · [Bake memory receipt](media/dune-vines/rebake-memory.json)

The full build with its rebaked field completed five registered 1080p views on the RX 7800 XT across separate noon and wet launches. The comparison checks the registered camera and exposure for each custom view and the production fleet and its detail choices for all five. The independent still review saw a more credible sandy opening and bending grass with a clear dock entrance. In the native crops, some stems still look suspended and the regular leaf spacing makes dotted branches visible from above. The ordinary V1 noon and V2 wet views had no conspicuous visual regression in that review. They are broader controls with measurable image variation. [Matched frames and submitted geometry](media/dune-vines/rebaked-pairs.json) · [Noon receipts](media/dune-vines/rebaked-noon-holdouts.json.gz) · [Wet receipts](media/dune-vines/rebaked-wet-trace-holdouts.json.gz)

![Earlier release, first vine study and rebaked refinement from the registered wet dock camera, with native crops below](media/dune-vines/rebaked-wet.jpg)

![Earlier release and rebaked refinement from standing, dock-overhead and coast-overhead noon views](media/dune-vines/rebaked-noon.jpg)

## Foreground route and loading

The candidate completed its first controllable V6 wet tour at the same 1080p High configuration. Across 60.12 seconds it delivered 2,534 intervals. All 2,198 rolling ten-second windows met 30 fps. The slowest averaged **30.80 fps**, the p95 was **33.4 ms** with the declared 0.2 ms timer allowance, the p99 was **33.5 ms**, and the maximum was **83.4 ms**. The guard closed the browser during the next traversal when available system commit dipped below 1 GiB. [First traversal and raw intervals](media/dune-vines/first-tour.json.gz) · [First-run scoring](media/dune-vines/first-tour-summary.json) · [Window data](media/dune-vines/first-tour-windows.csv.gz) · [Host timeline](media/dune-vines/first-tour-memory.json.gz)

A fresh full run later completed all three tours. Every one of its 6,494 rolling windows met 30 fps. Each traversal met the percentile limits with the fixed allowance, and the first controllable traversal had a maximum interval of exactly 100.0 ms. The 1080p station pacing problem and full-scene acceptance still remain. The ordinary build now includes the tested vegetation geometry and rebaked lighting bytes. [Timing and startup records](media/dune-vines/tour-repeat/timing.json) · [Every rolling window](media/dune-vines/tour-repeat/rolling-10s.csv.gz) · [Host timeline](media/dune-vines/tour-repeat/memory.json.gz)

| Fresh traversal | Average fps | Slowest ten seconds | p95 ms | p99 ms | Peak ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| [First controllable](media/dune-vines/tour-repeat/tour-first.json.gz) | 41.17 | 31.05 fps | 33.4 | 33.5 | 100.0 |
| [Warm 1](media/dune-vines/tour-repeat/tour-warm-1.json.gz) | 42.02 | 31.40 fps | 33.4 | 33.4 | 66.9 |
| [Warm 2](media/dune-vines/tour-repeat/tour-warm-2.json.gz) | 41.16 | 30.75 fps | 33.4 | 49.9 | 66.8 |

The focused 1080p station replay completed all four traversals. All 480 camera, traffic and detail witnesses matched the earlier ordinary renderer. The different raw recipe hashes reproduce from the checked-out text and its all-CRLF form. This replay's first p95 was 50.2 ms and its warmed p95 intervals were 50.0–50.1 ms. The earlier ordinary run measured 66.7 ms and 50.1 ms respectively. Both runs miss the station gate. The new recording's peak was 99.9 ms on first use, with 95.3 ms from readiness to the sampler. The runs were recorded at different times on the workstation. [Native station intervals](media/dune-vines/tour-repeat/station-first-playable.json.gz) · [Station statistics](media/dune-vines/tour-repeat/timing.json) · [Station memory](media/dune-vines/tour-repeat/station-memory.json.gz)

The first rebaked wet attempt also hit the guard during readiness. The successful retry retained a minimum of 2.21 GiB of system commit. The loading observer recorded 49.79 seconds between the first loading message and the ready signal, with 41.49 seconds under the compilation message. The message spans windshield preparation and the first and settled scene draws, so the observation brackets those stages together. It is one navigation and the loading medians remain open. [First wet interruption](media/dune-vines/rebaked-wet-first-memory.json) · [Successful wet memory](media/dune-vines/rebaked-wet-trace-memory.json) · [Loading states](media/dune-vines/rebaked-wet-startup.ndjson)

## Light between the leaves and sand

The contact survey traces the exact authored vine triangles within 0.50 m of each terrain sample with 64 cosine-weighted sky rays. Across the registered 33 m² foreground, leaves and stems block at least 10% of the geometrically available sky at 1.568 m² and at least 25% at 0.335 m². The hard centre ray of the noon sun is blocked across 0.458 m². The geometry-only test measures where a transport effect belongs. Leaf transmission and the physical radiance of the sky and solar disc still need a production treatment.

The isolated WebGPU contact comparison uses that visibility to attenuate terrain's indirect lighting. The sky-only frame changed 3,340 display pixels by more than four code levels. The direct-sun-only pair matched byte for byte. The right panel shows eight times the sky-only display difference. The test holds the plant geometry and wind phase fixed and uses simplified lighting. Its contact term is outside the ordinary build. [Contact ray grid](media/dune-vines/contact-rays.json.gz) · [Frame hashes and GPU receipt](media/dune-vines/contact-component.json)

![Baseline sky-only contact, terrain visibility applied, and an amplified image difference under the vine](media/dune-vines/contact-component.jpg)

## Reproduction

Apply the archived source patch in a clean checkout of `003791a` with the installed fleet, then regenerate the field. That patch includes the registered cameras and the wind-asset recorder. The lighting file itself is generated by the bake command. [Exact source patch](media/dune-vines/dune-vines-source.patch.gz)

```powershell
node --import tsx --test tests/dune-vines.test.ts tests/vegetation-placement.test.ts
node --import tsx bench/transport/dune-vine-ground.ts bench/results/dune-vines-geometry.json
node --import tsx scripts/bake-irradiance.ts
npm run build
```

For a matching 1080p run, serve each clean build and select one weather per fresh guarded Chrome process. Use `bench/transport/dune-vines-poses.json` as `BIOTA_ADDITIONAL_POSES`. For the wet arm use `vine-access-wet still-V2-wet`. For a separate noon arm set `BIOTA_HOLDOUT_START_WEATHER=noon` and request `vine-patch-noon vine-dune-overhead still-V1-noon`. Supply a distinct `BIOTA_COMMIT_RECEIPT` for each process. In the current harness, enable `BIOTA_HOLDOUT_STARTUP_TRACE=1` to retain the loading progress and raw commit samples. Apply the additional validation patch on the rebaked candidate before running the asset-contact check. [Validation patch](media/dune-vines/rebaked-validation.patch.gz)

```powershell
node --import ./bench/transport/station-commit-guard.mjs bench/transport/holdout-capture.mjs $origin $results $bundle vine-access-wet still-V2-wet
node --import ./bench/transport/station-commit-guard.mjs bench/transport/dune-vine-asset-capture.mjs $devOrigin $assetResults
node --import tsx bench/transport/dune-contact.ts $noonReceipt $surveyFile
node --import ./bench/transport/station-commit-guard.mjs bench/transport/dune-vine-asset-capture.mjs $devOrigin $contactResults $localSurveyUrl
```
