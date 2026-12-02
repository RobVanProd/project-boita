# Driver and dashboard lighting controls

The camera sees repeated bands across the driver's forearm and sleeve in the existing noon cockpit. The reviewed frame uses the anatomically connected arm rig. We hold the camera, pose, geometry, material inputs, weather, simulation time 42, exposure and native 1920 × 1080 resolution fixed across controls.

## Current release

The close cabin now uses a 6.5 mm receiver normal offset and a depth bias of −0.000012. It measures nearby shadow depth, resolves contact within 18 cm and integrates 32 filtered directions across the sun for more distant foliage. The full contribution applies within five metres of the cab and blends into the ordinary three street cascades at seven metres.

![The previous and current driver from the same native cockpit camera](media/cabin-light/filtered/V5-previous-current.jpg)

![The previous and current driver through the same windshield](media/cabin-light/filtered/V7-previous-current.jpg)

| Full-street source | Mean error against 13 rays | Mean error against 65 independent rays | p95 error against 65 rays |
| --- | ---: | ---: | ---: |
| Original wide street shadows | 0.173 | 0.162 | 0.504 |
| Previous close shadows | 0.219 | 0.211 | 0.659 |
| Filtered close shadows | 0.097 | 0.067 | 0.204 |

All 418 registered points saw the same geometry, noon sun, wind and leaf opacity. Mean car-only error fell from 0.078 to 0.028, without a falsely fully shaded point in that grid. At the two original blocked hand points one is now fully shaded. The other still leaks through the subpixel silhouette in the light map. Seven grid samples still reported full sunlight where the car blocked it. In ordinary V5 photography the fraction of adjacent sleeve pixels with display changes over 8% fell from 2.11% to 1.15%. The independent aperture test measures direct solar visibility through opaque leaves and gaps. Absolute daylight calibration inside the vehicle requires a matched radiance reference. [Per-region physical errors](media/cabin-light/filtered/summary.json) · [Independent ray witnesses](media/cabin-light/filtered/solar-witnesses.csv.gz)

The ordinary build reproduced the selected filter’s direct radiance at all 418 eligible held-out points and all 246 targeted points on skin and clothing. Of 848 raw samples, 16 differed between these two builds by over 0.000001 linear luminance. All 16 fell outside the preregistered material-interior or minimum-light thresholds; the largest absolute difference was 0.00718. After restoring the materials and casters, the complete V5 and V7 float buffers reproduced bit for bit. The two far-view buffers also matched their pre-change capture hashes. [Ordinary-build pixels and hashes](media/cabin-light/filtered/release.json) · [Display edge measurements](media/cabin-light/filtered/ordinary-edges.json)

On the RX 7800 XT, median CPU submission / summed active GPU passes across 32 diagnostic draws were 21.70 / 15.99 ms at V5 and 18.30 / 13.34 ms at V7, compared to earlier 21.05 / 15.40 and 19.55 / 13.99 ms. A separate normal-build session returned 28.05 / 18.74 and 19.45 / 14.29 ms. These close-view timings vary between sessions. Sustained interactive cadence requires a paced run of the integrated source.

A three-second V5 crop holds for one second and then shifts the camera sideways by up to 90 mm. All 90 eye matrices match across the two panels. The clip compares the wide street shadow against the selected experimental source along a frozen path. The 30 fps playback encodes deterministic simulation steps. Mean adjacent-pixel luminance change during the stationary opening was 0.536 display codes for the wide street control and 0.525 for the filtered source. [Matched motion MP4](media/cabin-light/filtered/cabin-replay.mp4) · [Path, frames and hashes](media/cabin-light/filtered/cabin-replay.json)

## Measured components

![Registered cockpit and its material, normal, direct, shadow and indirect controls](media/cabin-light/V5-cabin-controls.jpg)

The stepped forearm remains in the direct-only and specular-free renders. Its albedo is constant. The GPU shading normals follow the smoothly interpolated posed normals within 0.02° at the registered V5 samples. Removing receiver shadowing reduces the summed direct-luminance changes across the nine fully registered forearm edges from 0.295 to 0.031. Removing car casters alone reduces this to 0.134. Removing specular leaves 0.273. The tree and car still cast physically relevant shadows in ordinary rendering. The V7 line crosses different surface orientations and has a smaller shadow contribution to its largest pixel changes. The cotton weave itself generates high-frequency variation in both views. [Exterior controls](media/cabin-light/V7-cabin-controls.jpg) · [Raw registered edge and material measurements](media/cabin-light/cabin-light.json)

In V5 the tagged dashboard/gasket material pixels have median albedo luminance 0.0037, median indirect diffuse 0.0004 and median reflected environment 0.0042. Median opaque outgoing luminance is 0.0201. By comparison, the forearm has mean albedo 0.3127, mean direct 0.1258 and mean diffuse indirect 0.1128. The V7 crop sees a different mixture of dashboard surfaces, with median albedo 0.1175. The dark interior includes very dark substrates while skin receives substantial indirect light. Physical calibration of the cabin still needs a matched lighting reference. [Prior independent cabin-opening survey](CABIN_REFLECTIONS.md)

## Earlier close cabin shadows

![Same camera and sun. The right view uses a closer shadow projection for the driver and dashboard](media/cabin-light/V5-cabin-close.jpg)

The first close-shadow release added a sun projection for the driver, head scan, cabin controls, seats and interior panels. The same occluders cast it as the street shadow, including the cabin roof, vegetation, and rigid components on the vehicle shadow layer. Its coverage is 11.35 m wide at the registered lens, with 2,048 texels per side, giving 5.54 mm per texel in the light’s projection plane. The original street projections remain available as the viewer moves away. The local contribution is full within five metres of the cab center and fades to zero at seven metres. [View through the windshield](media/cabin-light/V7-cabin-close.jpg)

The matched street images show finer shadows crossing both the sleeve and forearm. The indirect-light field, exposure and glass response are common to both images. The near-field map allocates one single-sample 2,048 by 2,048 RGBA8 color attachment (16 MiB) and one depth24plus attachment. The implementation-dependent physical depth allocation was not measured.

### Previous close-filter production check

The full-street visual pair switches only the cabin shadow source. Both frames settle for 20 draws with the same time, camera, scene and display transform. A separate geometric control keeps the street visible and disables exterior shadow casters for its direct-light readbacks. It traces the frozen car's actual shadow-casting depth meshes, including the combined rigid casters and deformed arms, using 13 directions across the solar disk. All hardware fractions are normalized by the unshadowed direct radiance at the same pixel. The two-pixel material-ID margin and minimum unshadowed luminance of 0.004 apply equally to both sources. Two consecutive identical SHA-256 hashes on the entire 1920 by 1080 float buffer must follow a normal rendered frame for each measurement. [Native configuration and readback hashes](media/cabin-light/release-cabin.json) · [Per-pixel sun witnesses](media/cabin-light/release-cabin-witnesses.csv)

The release control retained 28 posed or rigidly batched car casters and temporarily disabled 324 exterior mesh casters. Each of the 30 native fields matched on its first two measured reads. The following values are mean absolute errors in the sun visibility fraction.

| Current registered region | Eligible pixels | Original street map | Close cabin map |
| --- | ---: | ---: | ---: |
| V5 forearm | 59 | 0.0040 | 0.0000 |
| V5 sleeve | 102 | 0.0046 | 0.0000 |
| V7 forearm | 14 | 0.1429 | 0.1429 |
| V7 sleeve | 71 | 0.0000 | 0.0000 |

The geometric reference had clear sun at 244 of these 246 points. At the two remaining V7 pixels, (710, 830) and (741, 821), the forearm or hand blocked all 13 reference rays, while both runtime maps returned full sun. The modest differences in this isolated car test and the much larger changes in the full-street images indicate that exterior casters produce much of the visible change. The isolated rays give no ground truth for foliage shadows. From the V1 and V2 far cameras, all 6,220,800 direct-radiance channels matched exactly with the close source switched on or off. The local map disabled its updates at both positions.

The current opaque V5 dashboard/gasket region contained 103,278 pixels, with median albedo luminance 0.00370, direct radiance 0.00221, diffuse indirect radiance 0.000343, and reflected radiance 0.00405. The skin medians were 0.421, 0.118, 0.151 and 0.0181 respectively. Surface selection also matters: the V7 dashboard/gasket region had an albedo median of 0.118. These material and light terms explain why increasing cabin exposure would change much more than the dark dashboard. Their absolute calibration still needs a matched cabin-lighting reference.

The earlier immutable full-asset build was measured on the Radeon RX 7800 XT at native 1080p. Median CPU submission and active GPU pass sums across 32 diagnostic renders were 21.55 / 15.79 ms at V5 and 19.45 / 14.22 ms at V7. The raw samples accompany the configuration. These snapshot timings do not establish paced-route throughput.

### Registered receiver-offset experiment

The 65 mm street normal offset is almost twelve close-map texels at V7. The following experiment holds the light, depth bias, PCF kernel, maps, two cameras and calibrated materials fixed. The alternative normal offsets are 16.25 mm and 6.5 mm. In addition to both original lines, a preselected 24-pixel grid covers the entire 680 by 480 crop, starting 12 pixels in from each edge. The same posed solar-disk oracle, material margin and direct luminance threshold apply to all three variants. We report mean absolute error and erroneous full sun or full shade for every view and material. A candidate must improve the two-sided error on the independent grid, retain each view/material mean error within 0.01 of the current source, and recover at least one of the two documented blocked forearm points. Any qualifying change also needs a real-street visual check for self-shadow acne. [Registered experiment code](../bench/transport/cabin-light-controls.mjs)

The additional grid retained 418 pixels. At offsets of 65, 16.25 and 6.5 mm, the mean absolute visibility error was 0.0781, 0.0463 and 0.0385. The respective counts of fully illuminated pixels that the solar disk classified as blocked were 28, 11 and 10. None of the three sources classified a fully open reference pixel as fully blocked. Most of the improvement came from cloth in both views. Both original V7 forearm misses persisted, so neither normal-offset change met the registered gate. [Per-region results](media/cabin-light/bias-controls.json) · [All measured rays](media/cabin-light/bias-witnesses.csv) · [Cockpit offset comparison](media/cabin-light/V5-cabin-bias.jpg) · [Exterior offset comparison](media/cabin-light/V7-cabin-bias.jpg)

At those two forearm misses the posed triangles' normals have solar-direction dot products of −0.081 and −0.304, while their interpolated normals give +0.370 and +0.038. The smooth material therefore accepts light from directions below the actual facets. A secondary receiver-depth offset also remains in the orthographic shadow comparison. A separately registered run holds the normal offset at 6.5 mm and tests depth bias values −0.00012, −0.000012, −0.0000024 and zero. It uses the same 418-point grid, original lines, two missed forearm points, full-street images and acceptance rule.

The same run also registered a full-street test at the unchanged lines and 24-pixel grid. Thirteen directions per point traverse the current native scene’s exterior depth-casting meshes, using their actual world and instance transforms. The reference deforms each plant forward to the frozen wind phase, tests bilinear leaf alpha at the triangle hit and records the first opaque surface in each direction. Its unobstructed directions are intersected with the posed car’s unobstructed directions. Each measured source is normalized by the same pixel with receiver shadows disabled. The ideal leaf coverage uses its original image, while runtime shadow filtering can select another level of detail. The reported sun fraction treats occupied leaf texels as opaque, matching the source's shadow model. Measuring spectral transmission through real leaves requires separate reference data. The source records unsupported caster deformations and checks that rays rise above the highest actual scene caster before termination.

### Where the skin and sleeve shadows come from

All first exterior intersections in the measured bundle were with coastal live-oak leaves (6,697 rays) or their supporting wood (233 rays). The trace considered 32 exterior instances in the cone around the cabin. All had supported deformation. Rays terminated over 141 m above the highest scene caster. In the 418-pixel held-out grid the reference mean sun visibility was 0.274. Only three pixels were fully lit and 89 were fully blocked. The remaining pixels saw a partially open solar disk in this foliage. [Actual blockers, per-region results and coverage assumptions](media/cabin-light/exterior-sun.json) · [Per-pixel cabin and exterior sun masks](media/cabin-light/exterior-sun-witnesses.csv)

| Source | Full-street grid mean absolute error | Car-only grid mean absolute error |
| --- | ---: | ---: |
| Original wide street projected shadow | 0.173 | — |
| Close projection with 65 mm normal offset | 0.219 | 0.078 |
| 6.5 mm normal offset | 0.162 | 0.039 |
| 6.5 mm normal, one-tenth original depth offset | 0.154 | 0.050 |
| 6.5 mm normal, one-fiftieth original depth offset | 0.150 | 0.076 |
| 6.5 mm normal, zero depth offset | 0.150 | 0.091 |

The original close projection improved the shape of the visible dappled shadows while increasing full-street visibility error. Lower normal and depth offsets moved the pattern toward its traced location, but two original back-facing hand triangles still leaked substantial sun. With zero depth offset their mean visibility remained 0.895 despite complete geometric blockage. In the previously correct V5 sleeve control this setting instead raised the isolated error from zero to 0.113. None of the offset pairs passed the complete registered criterion. The full-street result is a physical calibration gate for future cabin changes. [Full-street camera comparison](media/cabin-light/exterior-cabin-controls.jpg) · [Isolated depth-offset controls](media/cabin-light/depth-bias-controls.json) · [Depth-offset witnesses](media/cabin-light/depth-bias-witnesses.csv)

The next isolated filter test computes the receiving triangle’s shadow-space depth gradient and compares each of 16 texel-center depths against that texel’s predicted receiver depth. Current light, camera, wind, displacements, 418-point grid, solar disk, and photographs are reused. The same offset and local-regression criteria apply, together with a full-street grid error below the original wide street control.

The receiver-plane control at 6.5 mm with one-tenth depth offset reduced the isolated grid visibility error to 0.0306, against 0.0502 in the conventional filter at the same offsets. Its full-street error was 0.155, compared with 0.154 at the same conventional settings and 0.173 from the original wide map. At the two fully occluded V7 forearm points, 0.526 and 0.928 of the direct light still passed. The next control uses the same geometry, samples and nominal solar diameter, varying the radius of the filter with the estimated distance to the blocker. This tests whether close hand occluders and more distant leaves require different filtering at these cameras. [Receiver-plane measurements](media/cabin-light/receiver-plane/depth-bias-controls.json) · [Full-street receiver-plane measurements](media/cabin-light/receiver-plane/exterior-sun.json) · [Full-street receiver-plane images](media/cabin-light/receiver-plane/exterior-cabin-controls.jpg)

The distance-dependent search found leaf blockers at a median distance of 9.88 m and limbs at 10.46 m. With a 6.5 mm normal offset and one-tenth depth offset the trial lowered full-street mean error to 0.099 and car-only error to 0.025. It recovered the fully blocked forearm point (710, 830); the depth texel for (741, 821) still contained a surface about 199 mm behind the receiver. At the first point, in contrast, the unbiased stored surface was 10 mm in front of the normal-offset receiver. The independent geometry blocked all 13 solar directions at both points. [Actual light-map neighborhoods](media/cabin-light/blocker-distance/receiver.json) · [Full-street rays and blocker distances](media/cabin-light/blocker-distance/exterior-sun.json)

The 13-direction nearest-texel version introduced visible square changes across both sleeve and forearm. In the V5 sleeve, adjacent pixel pairs whose displayed-luminance step exceeded 8% rose from 2.11% in the current production map to 4.21%. The matched images and the isolated visibility figures are kept together. This version failed visual acceptance. The next control separates contact occlusion within 18 cm, uses bilinear weights in the blocker search, and integrates 32 filtered solar directions farther away. It must retain the registered geometric improvement, remove the visible square steps and reduce the sleeve edge excess. [Rejected native images](media/cabin-light/blocker-distance/exterior-cabin-controls.jpg) · [Edge measurements](media/cabin-light/blocker-distance/edges.json) · [Car-only witnesses](media/cabin-light/blocker-distance/depth-bias-controls.json)

For the filtered candidate the held-out grid also gets an independent 65-direction solar aperture with reversed, rotated angular order. The ordinary wide map, the close default and the proposed setting are scored against both integrations. An additional V5 replay holds the opening camera for 30 samples and shifts the eye laterally by up to 90 mm over the next 60, returning to its opening position. The original and candidate share all 90 matrices, time 42 and sun. This fixed-rate sequence is an image-stability test. Native pacing remains separately measured. The native close depth readback and registered normals also allow the previous filter to be replayed numerically without another GPU run.

## Registered comparisons

The V5 cabin image uses the 680 × 480 crop at (350, 570). The V7 exterior image uses the same crop size at (620, 390). The forearm and shirt lines in V5 run from (879, 966) to (926, 797) and from (523, 836) to (814, 924). V7 uses (704, 832) to (871, 784) and (840, 670) to (1092, 754). Coordinates start at the top left. The capture records actual material IDs and preserves a two-pixel interior margin. The independent triangle rays interpolate vertex normals in the posed skinned geometry.

For adjacent samples of the same surface within 6 mm of each other, a band edge has an absolute scene-linear opaque-luminance change of at least 2.5% of their mean, using a 0.02 luminance floor. This statistic describes local transitions along the registered lines. It cannot establish the cause on its own.

1. Compare albedo and measured shading normals with direct, indirect diffuse and reflected radiance.
2. Disable receiver shadowing, then restore it and disable the hero vehicle's shadow casters. This distinguishes shadows cast by the cabin from other scene shadows.
3. Zero the direct and indirect specular terms for the identified driver and dashboard surfaces. Check that the specular AOV actually goes to zero.
4. Compare measured shading normals with interpolated and face normals from the independently ray-tested triangles. For the cabin brightness question, report measured substrate albedo and the light reaching it before proposing a material or lighting change.

The original colors remain available through both the ordinary glass and the opaque diagnostic view. The side-by-side controls use a common scale for each direct-light comparison. [Capture program](../bench/transport/cabin-light-controls.mjs) · [Pixel analysis](../bench/transport/score-cabin-light.py)

## Sampling, shadow extent and sunlight through the cab

Three.js r181 samples 17 depth comparisons. The nearest cascade covers 86.08 m across 2,048 texels, or 42 mm per texel, and offsets receivers 65 mm along the geometric normal. Those distances are appreciable on a driver's forearm. These historical single-read controls use the earlier textured driver, sun and registered cameras. They open separate browsers and create the comparison textures with their intended filters. The settled current-rig check above supersedes single reads for production acceptance. The eight-metre control reduces the closest map's width to 11.41 m, or 5.6 mm per texel, keeping all three map sizes and the other two splits fixed. [Source fingerprints](media/cabin-light/source-inputs.json) · [Build hashes, view matrices, visibility and timing samples](media/cabin-light/cabin-shadow-filter.json)

![Cockpit view and shadow fraction through the same textured driver and cab](media/cabin-light/V5-shadow-comparison.jpg)

We also traced 13 rays within the sun's 0.266° angular radius from each sampled posed surface. Rays tested 56 opaque vehicle meshes in world space with a seven-metre limit. No alpha-cutout meshes were omitted from this specimen. Only points with at least 90% exterior visibility in the car-casters-off control enter the comparison. Error is the mean absolute difference between direct visibility in the renderer and the fraction of unobstructed rays. [Exterior windshield view and shadow fraction](media/cabin-light/V7-shadow-comparison.jpg)

| Region | Eligible points | Original | Linear comparison | Eight-metre first split | Pickup-centered 1,024² map | Cabin-only close cascade |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| V5 forearm | 19 | 0.289 | 0.302 | 0.114 | 0.057 | 0.119 |
| V5 sleeve | 37 | 0.119 | 0.143 | 0.000 | 0.650 | 0.000 |
| V7 forearm | 10 | 0.487 | 0.488 | 0.286 | 0.228 | 0.253 |
| V7 sleeve | 0 | — | — | — |

Linear comparison alone reduced adjacent V5 forearm visibility jumps above 0.04 from 120 to 47 per thousand eligible pixel pairs. The sleeve fell from 22 to 0.5. Both regions moved farther from the independent geometric result. The eight-metre control improved geometric agreement while revealing sharper internal occluders. Changing a global split would reassign street shadows from eight metres to the original first split, so the resolution control remains experimental.

A fourth build retained the original street cascades and used a six-metre-wide, 1,024² map for the driver and dashboard at close range. Its 6 mm normal offset and 0.00002 depth bias improved agreement on the skin in both views. The V5 sleeve failed the comparison. Removing the car casters showed that the separate local map also changed the visible contribution of exterior occluders at the registered sleeve points. Mean exterior visibility fell from 0.980 to 0.532. Only four sleeve points remained at least 90% exterior-clear in every build. On those four, dividing composite visibility by each build’s own exterior visibility gave cabin-occlusion errors of 0.145 in the original and 0.352 in the local-map candidate. This pickup-centered configuration was rejected.

Median CPU submission and active GPU pass sums in milliseconds were 21.95 / 15.73 at V5 and 18.10 / 12.48 at V7 for the original. Linear comparison measured 20.00 / 14.29 and 16.40 / 11.34, and the shorter split measured 21.25 / 14.94 and 16.25 / 11.27. The pickup-centered map measured 22.55 / 15.99 and 19.60 / 13.89. The cabin-only close cascade measured 22.20 / 15.99 and 18.50 / 13.11. Each value describes 32 diagnostic renders in one session. Small timing differences need a paced repeated test before they support a performance claim.

An earlier attempt to change an allocated depth texture's filter and re-upload it at runtime reduced V5 mean skin visibility from 0.620 to 0.022. Restoring the setting on that texture failed to recover its original result. The source-built comparisons above use fresh allocations throughout.

### Reproduce

The historical close-filter patches apply to the earlier source in commit `572ff61`. Run the capture from the repository root against a local high-quality native build with its actual production assets and expected JavaScript SHA-256. The `components` run writes the individual native radiance and geometry buffers. The `frozen` run writes native sunlight controls, posed ray witnesses and timing samples. Keep one output directory per immutable build. To reproduce the two interventions, apply just the [comparison sampler patch](../bench/transport/cabin-controls/linear.patch) or the [short-split patch](../bench/transport/cabin-controls/short-split.patch) to separate baseline checkouts before building.

```text
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5550 output/base EXPECTED_BASE_SHA frozen
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5551 output/linear EXPECTED_LINEAR_SHA frozen
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5552 output/short-split EXPECTED_SHORT_SPLIT_SHA frozen
python bench/transport/score-cabin-filter.py output/base output/report --linear output/linear --reference output/short-split
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5588 output/production EXPECTED_PRODUCTION_SHA frozen --range --settled
python bench/transport/score-cabin-release.py output/production output/report
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5588 output/depth EXPECTED_PRODUCTION_SHA frozen --settled --range --cabin-bias --depth-bias --exterior-rays
python bench/transport/score-cabin-bias.py output/depth output/report --depth-bias
python bench/transport/score-cabin-exterior.py output/depth output/report
```

The default verifier accepts a compiled production bundle, the original experiment’s registered data, and a fresh output folder. It reads ordinary radiance before isolating the vehicle casters and removing receiver shadows. The separate parameter-sweep and replay harnesses expect the selected 32-direction shader built with the historical 65 mm base offset; the experiment applies the 0.1 factors at runtime. The ordinary production build already includes those factors.

```text
node bench/transport/cabin-light-controls.mjs http://127.0.0.1:5588/area/ output/area EXPECTED_CANDIDATE_SHA frozen --settled --range --cabin-bias --depth-bias --exterior-rays --disk-confidence --sweep
python bench/transport/score-cabin-bias.py output/area output/area-score --depth-bias
python bench/transport/score-cabin-exterior.py output/area output/area-score
node bench/transport/verify-cabin-release.mjs http://127.0.0.1:5588/filtered/ EXPECTED_RELEASE_SHA output/area output/default
python bench/transport/score-cabin-sweep.py output/area output/area-score
python bench/transport/score-cabin-edges.py output/area-score/edges.json previous=output/depth/closeImage filtered=output/area/fineDepth
python bench/transport/score-cabin-edges.py output/default/edges.json old=output/depth/closeImage release=output/default/default --registered output/area
python bench/transport/score-cabin-promotion.py output/depth output/area output/default output/area-score output/published
```
