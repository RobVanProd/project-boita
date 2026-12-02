# Driver and dashboard lighting controls

The camera sees repeated bands across the driver's forearm and sleeve in the existing noon cockpit. The reviewed frame uses the anatomically connected arm rig. We hold the camera, pose, geometry, material inputs, weather, simulation time 42, exposure and native 1920 Ã— 1080 resolution fixed across controls.

## Measured components

![Registered cockpit and its material, normal, direct, shadow and indirect controls](media/cabin-light/V5-cabin-controls.jpg)

The stepped forearm remains in the direct-only and specular-free renders. Its albedo is constant. The GPU shading normals follow the smoothly interpolated posed normals within 0.02Â° at the registered V5 samples. Removing receiver shadowing reduces the summed direct-luminance changes across the nine fully registered forearm edges from 0.295 to 0.031. Removing car casters alone reduces this to 0.134. Removing specular leaves 0.273. The tree and car still cast physically relevant shadows in ordinary rendering. The V7 line crosses different surface orientations and has a smaller shadow contribution to its largest pixel changes. The cotton weave itself generates high-frequency variation in both views. [Exterior controls](media/cabin-light/V7-cabin-controls.jpg) Â· [Raw registered edge and material measurements](media/cabin-light/cabin-light.json)

In V5 the tagged dashboard/gasket material pixels have median albedo luminance 0.0037, median indirect diffuse 0.0004 and median reflected environment 0.0042. Median opaque outgoing luminance is 0.0201. By comparison, the forearm has mean albedo 0.3127, mean direct 0.1258 and mean diffuse indirect 0.1128. The V7 crop sees a different mixture of dashboard surfaces, with median albedo 0.1175. The dark interior includes very dark substrates while skin receives substantial indirect light. These results isolate the contributing signals; physical calibration of the cabin still needs a matched lighting reference. [Prior independent cabin-opening survey](CABIN_REFLECTIONS.md)

## Registered comparisons

The V5 cabin image uses the 680 Ã— 480 crop at (350, 570). The V7 exterior image uses the same crop size at (620, 390). The forearm and shirt lines in V5 run from (879, 966) to (926, 797) and from (523, 836) to (814, 924). V7 uses (704, 832) to (871, 784) and (840, 670) to (1092, 754). Coordinates start at the top left. The capture records actual material IDs and preserves a two-pixel interior margin. The independent triangle rays interpolate vertex normals in the posed skinned geometry.

For adjacent samples of the same surface within 6 mm of each other, a band edge has an absolute scene-linear opaque-luminance change of at least 2.5% of their mean, using a 0.02 luminance floor. This statistic describes local transitions along the registered lines. It cannot establish the cause on its own.

1. Compare albedo and measured shading normals with direct, indirect diffuse and reflected radiance.
2. Disable receiver shadowing, then restore it and disable the hero vehicle's shadow casters. This distinguishes shadows cast by the cabin from other scene shadows.
3. Zero the direct and indirect specular terms for the identified driver and dashboard surfaces. Check that the specular AOV actually goes to zero.
4. Compare measured shading normals with interpolated and face normals from the independently ray-tested triangles. For the cabin brightness question, report measured substrate albedo and the light reaching it before proposing a material or lighting change.

The original colors remain available through both the ordinary glass and the opaque diagnostic view. The side-by-side controls use a common scale for each direct-light comparison. [Capture program](../bench/transport/cabin-light-controls.mjs) Â· [Pixel analysis](../bench/transport/score-cabin-light.py)

## Sampling, shadow extent and sunlight through the cab

Three.js r181 samples 17 depth comparisons. The nearest cascade covers 86.08 m across 2,048 texels, or 42 mm per texel, and offsets receivers 65 mm along the geometric normal. Those distances are appreciable on a driver's forearm. The following fresh builds use the same later textured driver, sun and registered cameras. They open separate browsers and create the comparison textures with their intended filters. The eight-metre control reduces the closest map's width to 11.41 m, or 5.6 mm per texel, keeping all three map sizes and the other two splits fixed. [Source fingerprints](media/cabin-light/source-inputs.json) · [Build hashes, view matrices, visibility and timing samples](media/cabin-light/cabin-shadow-filter.json)

![Cockpit view and shadow fraction through the same textured driver and cab](media/cabin-light/V5-shadow-comparison.jpg)

We also traced 13 rays within the sun's 0.266° angular radius from each sampled posed surface. Rays tested 56 opaque vehicle meshes in world space with a seven-metre limit. No alpha-cutout meshes were omitted from this specimen. Only points with at least 90% exterior visibility in the car-casters-off control enter the comparison. Error is the mean absolute difference between direct visibility in the renderer and the fraction of unobstructed rays. [Exterior windshield view and shadow fraction](media/cabin-light/V7-shadow-comparison.jpg)

| Region | Eligible points | Original | Linear comparison | Eight-metre first split | Pickup-centered 1,024� map |
| --- | ---: | ---: | ---: | ---: | ---: |
| V5 forearm | 19 | 0.289 | 0.302 | 0.114 | 0.057 |
| V5 sleeve | 37 | 0.119 | 0.143 | 0.000 | 0.650 |
| V7 forearm | 10 | 0.487 | 0.488 | 0.286 | 0.228 |
| V7 sleeve | 0 | — | — | — |

Linear comparison alone reduced adjacent V5 forearm visibility jumps above 0.04 from 120 to 47 per thousand eligible pixel pairs. The sleeve fell from 22 to 0.5. Both regions moved farther from the independent geometric result. The eight-metre control improved geometric agreement while revealing sharper internal occluders. Changing a global split would reassign street shadows from eight metres to the original first split, so the resolution control remains experimental.

A fourth build retained the original street cascades and used a six-metre-wide, 1,024� map for the driver and dashboard at close range. Its 6 mm normal offset and 0.00002 depth bias improved agreement on the skin in both views. The V5 sleeve failed the comparison. Removing the car casters showed that the separate local map also changed the visible contribution of exterior occluders at the registered sleeve points. Mean exterior visibility fell from 0.980 to 0.532. Only four sleeve points remained at least 90% exterior-clear in every build. On those four, dividing composite visibility by each build�s own exterior visibility gave cabin-occlusion errors of 0.145 in the original and 0.352 in the local-map candidate. The public street keeps its original shadow behavior while this configuration is investigated.

Median CPU submission and active GPU pass sums in milliseconds were 21.95 / 15.73 at V5 and 18.10 / 12.48 at V7 for the original. Linear comparison measured 20.00 / 14.29 and 16.40 / 11.34, and the shorter split measured 21.25 / 14.94 and 16.25 / 11.27. The pickup-centered map measured 22.55 / 15.99 and 19.60 / 13.89. Each value describes 32 diagnostic renders in one session. Small timing differences need a paced repeated test before they support a performance claim.

An earlier attempt to change an allocated depth texture's filter and re-upload it at runtime reduced V5 mean skin visibility from 0.620 to 0.022. Restoring the setting on that texture failed to recover its original result. The source-built comparisons above use fresh allocations throughout.

### Reproduce

Run the capture from the repository root against a local high-quality native build with its actual production assets and expected JavaScript SHA-256. The `components` run writes the individual native radiance and geometry buffers. The `frozen` run writes native sunlight controls, posed ray witnesses and timing samples. Keep one output directory per immutable build. To reproduce the two interventions, apply just the [comparison sampler patch](../bench/transport/cabin-controls/linear.patch) or the [short-split patch](../bench/transport/cabin-controls/short-split.patch) to separate baseline checkouts before building.

```text
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5550 output/base EXPECTED_BASE_SHA frozen
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5551 output/linear EXPECTED_LINEAR_SHA frozen
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5552 output/short-split EXPECTED_SHORT_SPLIT_SHA frozen
python bench/transport/score-cabin-filter.py output/base output/report --linear output/linear --reference output/short-split
```
