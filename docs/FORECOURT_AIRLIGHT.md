# Wet forecourt glare and airlight

BIOTA’s wet forecourt washed out for two different reasons. Across the registered aerial pavement, removing the atmospheric term took mean displayed luminance from 166.85 to 91.00. Suppressing the pavement film’s smoothing while retaining moisture darkening moved it to 164.12. At eye height near the fourth parking bay, removing the atmosphere moved the bright patch by less than one display code. Reducing pavement smoothing by half moved it from 180.72 to 154.75. The two independent controls retain the original wet sky, camera and exposure.

![Native wet forecourt controls from above and at eye height](media/forecourt-airlight/diagnostic-controls.jpg)

| Wet asphalt sample | Surface albedo | Perceptual roughness | Direct | Indirect diffuse | Reflected environment | Opaque beauty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Overhead, 6,523 samples | .0774 | .4569 | .0409 | .0391 | .0320 | .1119 |
| Eye height, original, 19,052 samples | .0849 | .4493 | .2124 | .0386 | .1734 | .4244 |
| Eye height, half film | .0849 | .6023 | .1128 | .0392 | .1235 | .2755 |
| Eye height, absorption only | .0849 | .7555 | .0656 | .0396 | .0699 | .1751 |

The surface terms use linear-sRGB luminance on unjittered, fog-free opaque render buffers. A world-position witness identifies the asphalt plane before aggregation. Display values come from tone-mapped frames. The measured close patch includes direct sun and reflected sky, which is consistent with the after-rain weather preset. The half-film trial reduced the broad returned light while retaining a recognizable wet highlight. [Camera, renderer and input hashes](media/forecourt-airlight/diagnostics.json) · [Registered regions and component measurements](media/forecourt-airlight/scores.json)

## Source changes

The atmosphere originally assigned airlight using the horizontal bearing of the pixel’s view ray. That applied the photographed horizon’s radiance even to rays pointed down at the ground. The revised fog blends into a separate, precomputed directional integral for downward rays. It integrates the same decoded sky and a uniform Lambertian lower hemisphere using the Henyey–Greenstein phase function. The lower hemisphere reflects 15% of the diffuse sky irradiance. An asymmetry parameter of 0.65 and the lower-hemisphere reflectance are scene-wide modeling assumptions. The shader samples five elevation rings. Each ring uses the mean and first azimuth harmonic of eight integrated sectors, which fits into fifteen RGB uniforms and gives one value at the nadir. An earlier texture-based trial failed pipeline validation on the forecourt. The uniform version passed the native opening. The shader retains the horizon behavior below a steepness of 0.04 and completes the blend at 0.45, where steepness is the negative vertical component of the unit camera ray. Light transmission still follows the original extinction and distance. This is a directional approximation to in-scattering. Local fog, cloud and ground variations would require a spatial model. [Photographic transfer generator](../scripts/derive-sky-transport.py) · [Hillaire’s atmospheric transport paper](https://sebh.github.io/publications/egsr2020.pdf)

The parking bays also apply half of the existing roughness and normal flattening under rain, including the registered paint strip. Wet albedo still responds to the same moisture, and the smoother film continues to produce a stronger highlight than the absorption-only control. The half-strength response is derived from the registered comparison. A measured BRDF for the specific lot and a graded volume for ponded water would be needed for physical calibration. [Pavement shader](../src/world/ground-materials.ts) · [Jensen et al. on wet materials](https://graphics.stanford.edu/~henrik/papers/egwr99/egwr99.pdf)

## Matched native frames

![Wet forecourt before and after from above and at eye height](media/forecourt-airlight/forecourt.jpg)

Both runs captured nine identical views using High WebGPU at native 1920 × 1080 on the RX 7800 XT with the installed City Sample fleet. The registered wet forecourt from above dropped from 166.20 to 100.97 mean displayed luminance. The eye-height rectangle dropped from 187.55 to 156.26. The same dry pavement rectangle changed by a mean absolute 1.30 display codes, and the distant wet shoreline and skyline sample changed by 0.023. From above at noon the forecourt dropped by 14.21 codes with the new airlight. These are matched output comparisons and the rectangles differ from the masks used to decompose surface contributions above. [Full comparison sheet](media/forecourt-airlight/comparisons.jpg) · [Matched image hashes and sample rectangles](media/forecourt-airlight/captures.json)

The tested candidate and the clean source release `c5bfcd1` produced byte-identical compiled rendering logic. The binaries differ in two embedded commit strings and the diagnostics flag reporting the tree’s state. The ordinary workstation preview now serves the clean release. The overhead wet launch also gained contrast between water and foam. [Local preview](http://127.0.0.1:5185/) · [Release and fleet fingerprints](media/forecourt-airlight/preview.json) The whole-scene visual acceptance gate and the previous frame-time percentile failure remain open.

## Reproduction

Apply the [display and buffer instrumentation patch](media/forecourt-airlight/diagnostic.patch) to a separate checkout of `91383cb` for the diagnostic controls. Build with the same ordinary fleet. Run the [audit recorder](../bench/transport/yard-wet-audit.mjs) with the local URL, output directory, module SHA-256 and the view names `V1-wet bay-edge-wet bay-edge-noon`. Run the [measurement script](../bench/transport/yard-wet-score.py) on the resulting directory. The two raw datasets are retained on the development workstation. For ordinary comparisons use [holdout-capture.mjs](../bench/transport/holdout-capture.mjs) with the [parking camera extension](../bench/transport/yard-poses.json) for both the old and new builds. Run [compare-yard-airlight.py](../bench/transport/compare-yard-airlight.py) on their outputs to reproduce both sheets and the frame scores.
