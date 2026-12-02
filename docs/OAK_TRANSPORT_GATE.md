# Released oak transport gate

## Registration before the first candidate

Use the ordinary station wood and folded sprig geometry, four production maps, registered 40° mid views, 320 × 180 sensor, 42 s clock, and the HDR lighting and exposure in the released study. Preserve the old fields, materials, source revision, cameras and raw buffers as controls. No changes to the tree or output settings during lighting comparisons. The additional coverage direction is the backlit mid camera rotated +90° around the vertical trunk axis at the same distance, under noon light. The independent whole-street holdouts remain additional gates.

* Bark uses the released study's current joint wood mask, frozen before candidates. Preserve all pixels where the original native wood removal changes albedo and Cycles seeds 17 and 83 identify wood, with the original one-pixel reference-ID interior. Also retain its upper and lower halves, split at sensor row 90, for detection of spatial cancellation. Report the whole mask and both parts separately; keep low-signal cases and their counts.
* Gray registration uses the 18%-reflectance matte ground already in both renderers. Use the fixed inclusive rectangle x=16..47, y=143..158 intersected with the ground ID in both original seeds. In each light retain the resulting fixed mask. The denominator for each bark mask is max(mean reference luminance over its own mask, 0.01 times mean reference luminance over that light's gray mask). Compute signed mean error and mean absolute pixel error in linear Rec.709; require absolute bias ≤10% and normalized MAE ≤15% separately. Publish the achieved errors even where convergence or material closure remains unresolved.
* Register crown regions as two contiguous rectangles x=0..159 and 160..319, y=0..109. Keep each rectangle's full pixel count as the denominator. Include every sky hole, twig and foreground occluder within the rectangle. Score each camera/region independently against antialiased same-scene foliage visibility, plus full-frame projected totals and silhouette intersection-over-union. Require ≤2 percentage points of absolute difference in each region. The historical material-ID pass is a registration control. Use a unit-emitting foliage mask over opaque black wood, black ground and a black world to converge the reference primary coverage. Report instantaneous and temporally resolved native outputs, stationary-wind and rotating-camera motion separately.
* Resolve leaves using fixed exterior azimuth/height triples from the prior blade study against the actual current sprig geometry and its alpha-tested texels. Score the largest visible opaque component connected to the selected surface around its projected centre; keep empty selections and report them as unresolved. Spatially averaged crown pixels and resolved leaf interiors are reported separately.

Reference controls use independent seeds and the same geometry and BSDF in camera-lit and diagnostic renders. Compare 64 and 256 spp before escalating to 1024 spp for the affected view. Require paired seed mean disagreement below 1% of the same normalizer and normalized mean absolute difference between independent reference estimators below 5%; report any unmet convergence floor. Check the reference alpha footprint, sky orientation and grazing tissue transmittance.

## First experiments

1. **Alpha minification.** The runtime uses ordinary colour mipmaps for the four-sprig atlas. At a fixed cutoff, thresholding averaged alpha can change projected coverage. Test coverage-preserving alpha mips against the same pigment, cutoff and geometry. Reject a candidate if any crown region crosses the two-point bound from a passing baseline, if aggregate coverage improves by collapsing holes, or if motion introduces new flicker.
2. **Diffuse occlusion.** The voxelizer sums the absolute projections on the three coordinate axes. This overestimates projected area of oblique surfaces for directions in which the signed projections cancel. Test actual directional projections and foliage transmission through independently overlapping elements. Compare sky-only and bounce buffers before composite. Reject any candidate that worsens a held-out condition's bark error beyond reference uncertainty or changes open-sky energy. Measure direct-only, sky-only and neutral receiver controls before changing pigment.
3. **Leaf closure.** Runtime foliage transmits direct solar light only and varies optical depth with incident angle. Cycles currently adds a reciprocal diffuse transmission closure independent of incidence. Measure this discrepancy in a resolved tissue fixture; include matching angular attenuation and a backside integral of the obstructed sky before attributing crown discrepancies to lighting. Reject any energy-creating or unshadowed backlight. Compare equal closures before interpreting the gate.

A failed experiment stays in the ledger with its settings and evidence. Global light gains, albedo changes and camera/exposure changes are outside these experiments.
## Surface receiver and direct-light controls

The directional cutout field improves the registered wood means but leaves substantial spatial error. Test camera-independent diffuse transfer evaluated on the actual static wood in two representations. The vertex control averages coincident corners through the ordinary indexed receiver. The atlas control registers a second UV set and evaluates sky and bounced return over surface area so normal-map variation and branch-shadow boundaries can vary within triangles. Preserve pigment, direct lights, specular and screen-space processing. Reject either as a release representation if it misses the fixed bark gates, loses wind attachment, or assumes the isolated lighting surroundings in the street. Compare direct-light, roughness and normal buffers independently. A neutral gray reference and the prior masks remain fixed.
## First measured results

All archived source masks and gray patches have SHA-256 receipts. At 64 samples per pixel, paired-seed per-pixel disagreement in the full bark region is 22.3%, 17.2% and 22.3% under backlight, front light and overcast. The reference now uses two independent 2,048-sample renders in backlight and overcast and two independent 1,024-sample renders in front light. All nine region-level estimates meet the registered convergence criteria. Per-pixel mean absolute disagreement ranges from 3.7% to 4.6%, and the greatest difference between seed means is 0.10%.

| Native 320 × 180, fixed wood mask | Backlit bias / NMAE | Front-lit bias / NMAE | Overcast bias / NMAE |
| --- | ---: | ---: | ---: |
| Released material and field | −45.9 / 49.1% | −30.3 / 33.0% | −34.7 / 40.3% |
| Directional cutout field and authored spray mips | −34.3 / 40.2% | −17.8 / 27.9% | −24.9 / 34.2% |
| Same mips with camera-independent corner sky/bounce | −10.02 / 22.4% | +0.65 / 19.5% | −1.98 / 18.5% |

Numbers compare native foreground radiance against the converged two-seed reference. The upper/lower regions, normalized errors and gray levels remain available separately. The native run used the same wind geometry, registration and four decoded maps as the prior study. The corner control traces skylight and eight-bounce return offline at the actual wood corners, independent of the cameras. Native direct light, specular response and screen-space passes stay enabled. Backlit mean bias misses the 10% bound, as do all nine absolute-error measurements. The baked receiver describes the isolated tree and ground. [Frozen baseline](media/oak-gate/baseline-converged/bark.csv) · [Directional field](media/oak-gate/directional-converged/bark.csv) · [Per-corner receiver](media/oak-gate/vertex-converged/bark.csv)

Bilinear alpha area in raw uncorrected mip levels climbs from ~18% to ~30% under minification. The fitted chain holds about 18% through the four-texel level. All eight fixed crown rectangles land within two percentage points of the two-seed 256-spp primary-coverage reference. Their measured biases range from −1.89 to −0.79 points. The original material overfills the six originally captured regions by 5.23–7.48 points. The candidate's silhouette intersection-over-union also falls, e.g. from 0.831 to 0.807 in the left backlit region; coverage and visual acceptance remain separate. [Original coverage](media/oak-gate/baseline-256/coverage.csv) · [Four registered candidate views](media/oak-gate/directional-1024/coverage.csv)

A rejected coverage control replaced opaque wood with a zero-strength emitting shader. Cycles dropped its 12,467 backlit wood-ID pixels. Valid captures retain the original opaque shading closures under black lighting, established before scoring. The coverage pass raises the transparent-ray limit, which changes three front-lit sky/leaf material-ID pixels, recorded in the CSV. All center-sampled wood IDs match. The weighted masks use the full antialiased foliage signal.

On the path-traced receiver the front-lit native direct pass contributes 0.01219 mean luminance versus approximately 0.01007 in the reference solar-only difference. The p50/p95 shading-normal angular differences are about 2.1°/5.9°. Removing the entire screen-space term improves the mean backlit bias from −10.0% to −0.8%, but still leaves 20.2% NMAE. The corresponding front and overcast mean biases become +6.2% and +6.5%. A global ambient correction would obscure these differences. The current bark and motion gates remain open.

## Photographed leaf interiors

The three predefined outer-crown sectors contain resolved tissue at atlas texels (218,158), (278,670) and (331,286). Each comparison retains the central connected region where both reference seeds intersect the registered triangle and the native full-scene albedo agrees with that triangle alone. Two pixels are removed around the mask boundary. Both runtime captures use the same fitted mip chain, directional field, geometry and weather.

| Leaf | Shared pixels | Previous bias / NMAE | Reciprocal sheet bias / NMAE | Paired Cycles seed disagreement |
| --- | ---: | ---: | ---: | ---: |
| 1 | 12,612 | −51.7 / 51.7% | −1.4 / 7.0% | 4.9% |
| 2 | 34,487 | −61.7 / 61.7% | −7.0 / 33.2% | 2.9% |
| 3 | 18,775 | −26.2 / 26.2% | −12.6 / 12.6% | 2.6% |

The station oak now receives the same reciprocal Lambertian transmission used in Cycles: the reflected pigment term reserves energy, the tissue absorbs the remaining RGB signal, and only incident light from the opposite hemisphere contributes to transmission. Direct light uses the existing shadow. Diffuse sky and bounce use the opposite-facing spatial visibility and return. The two-sided transport uses the existing 230 μm tissue model and its estimated absorption coefficients. A close-up of leaf 2 still shows distinctly shaped shadows in Cycles, while the realtime leaf is relatively smooth. Increasing leaf 2 from 256 to 1,024 samples per seed reduces paired-seed disagreement from 6.0% to 2.9% on the same 34,487 pixels. The spatial shadow error persists. [Registered leaf comparison](media/oak-gate/leaf-converged/resolved-leaves.jpg) · [Full linear measurements and masks](media/oak-gate/leaf-converged/leaves.csv)

## Motion and surface controls

The two 1080p clips use the same 120 exact poses and wind times at 24 exported frames per second. The camera is stationary for the first two seconds, followed by a slow orbit. Fitted filtering increases the decoded mean absolute per-pixel luma change in the registered crown strip from 2.75 to 3.15 codes during stationary wind, and from 26.21 to 28.79 during the orbit. This measure includes real leaf motion, parallax and VP9 quantization. The fixed-camera mean coverage improves, but the silhouette overlap and motion figures warrant keeping the temporal gate open. [Raw / fitted paired motion](media/oak-gate/crown-motion-pair.mp4) · [Full raw replay](media/oak-gate/crown-raw.webm) · [Full fitted replay](media/oak-gate/crown-fitted.webm) · [Motion and synchronization receipt](media/oak-gate/motion.json)

Opaque bark pixels behind transparent atlas texels exposed an error in the original Cycles material AOVs. Every cutout intersection wrote its own pigment and roughness into these additive diagnostic buffers, including rejected texels. The corrected reference weights each diagnostic by the same alpha cutoff as its surface. For each light, its 64-sample beauty output is bit-identical to the corresponding original render. The registered native roughness now reads approximately 0.050–0.052 above the corrected Cycles roughness, with median shading-normal differences of 2.1–2.5° and 95th percentiles of 5.9–8.3°. Native geometry roughness filtering and direction-dependent glossy return still require separate evaluation. [Surface and indirect-light controls](media/oak-gate/components.csv)

### Preregistered shadow follow-up

Test whether centimeter-scale leaf shadows disappear through coarse cascade sampling or receiver bias. Preserve the same leaves, camera, diffuse sheet, light, exposure and masks. First bound the nearest cascade to the physical ten-metre study segment using a fixed logarithmic split, then derive receiver normal bias from a half projected shadow texel and depth bias from one quarter texel along the light direction. Keep the farthest caster range and all three maps. Measure bark and resolved-leaf absolute error and look for false shadowing on exposed wood and neutral ground. Reject the experiment for production if it increases acne, drops far shadow detail or worsens a held-out bark condition. These shadow trials do not alter the release until separately reviewed on the ordinary route.

The paired near-cascade trial reduced the direct solar error on leaf 2 from 34.2% to 22.8% of the full reference luminance, and reduced its composite NMAE from 33.2% to 23.9%. The change raised leaf 3's composite error from 12.6% to 18.9% and worsened overcast bark. The published shadow settings remain appropriate for these controls. [Solar-only comparison](media/oak-gate/shadow-controls/solar-leaves.jpg) · [Measured changes](media/oak-gate/shadow-controls/shadows.csv)

### Crown coverage through temporal antialiasing

Measure the actual 72-frame settled white foliage matte, repeat with opposite polarity, and compare each to the fixed antialiased Cycles coverage. Freeze time, wind, camera, crop rectangles and the 32 frames averaged from the native primary and pre-AA buffers. Reject a filter that exceeds two percentage points, loses silhouette agreement or introduces motion noise. A separate footprint control estimates the fraction of the bilinear base-level atlas above the authored threshold before applying a surface-anchored stochastic cutout. It misses by 7.86–11.92 points and loses silhouette overlap in all eight rectangles. [Rejected footprint control](media/oak-gate/matte/footprint-resolved.csv)

Both polarities of the fitted photographic filter land within 0.84–1.72 percentage points before temporal antialiasing. The settled white-on-black matte misses by 4.44–7.31 points and the opposite polarity misses by 2.72–5.65 points. The measurements retain the original luminance weighting and depth-history rejection. A registered filter control disables only the luminance-dependent sample weights in the pinned Three.js resolve; its measurements must be evaluated separately. [White primary](media/oak-gate/matte/forward-fitted-scene.csv) · [White settled](media/oak-gate/matte/forward-fitted-resolved.csv) · [Reverse settled](media/oak-gate/matte/inverse-fitted-resolved.csv)

Removing the two luminance-dependent weights reduced the largest white/black difference from 1.886 to 0.027 percentage points. Both resolved polarities still underfill all eight regions, by 3.46–6.31 points. The primary buffers from the same two hardware sessions agree and stay within 1.72 points of Cycles. This separates the brightness-dependent bias from a larger temporal coverage loss. [White linear-weight control](media/oak-gate/matte/linear-forward-resolved.csv) · [Reverse control](media/oak-gate/matte/linear-inverse-resolved.csv)

The published historical scores above used Cycles Combined. Inspecting the reference image revealed a faintly lit trunk under the unit-emitting leaves. Its red, green and blue channels differed by as much as 0.060. The archived Emission pass records the primary unit-leaf signal alone. It is achromatic and removes 0.46–0.76 percentage points from the reference occupancy in the fixed rectangles. With the same native captures, poses, masks and two-point limit, primary coverage now misses by 0.08–1.07 points, ordinary white-on-black by 3.69–6.84, and the linear-weight white-on-black control by 2.74–5.79. The opposite ordinary polarity passes one rectangle. The settled coverage gate remains open. [Corrected cross-render comparison](media/oak-gate/matte/resolve.png) · [All frozen regions and both polarities](media/oak-gate/matte/emission-coverage.csv)

The reference script now explicitly gives opaque wood and ground zero-emission absorbers while preserving their sidedness and the cutout foliage. Across four cameras and both 256-spp seeds, the fresh absorber control has identical Combined and Emission values in every pixel. Its measured occupancy is also identical to that of the archived Emission channel in every frozen rectangle. The earlier EXRs and their original Combined scores remain available. To reproduce the audit with both historical and current output folders, run `python bench/transport/oak-coverage-sheet.py $oak "$media/matte/resolve.png" --audit "$media/matte/emission-coverage.csv" --black-control "$oak/coverage-black-absorber"`.

Test the depth-history decision independently. Where a stationary surface appears to replace a nearer previous sample, examine its four one-pixel neighbors. Retain history only if a neighbor has the former depth and moves as static geometry should under the same camera. Continue rejecting history when the former occluder moved or disappeared. Use the existing depth tolerance and camera reprojection tolerance. Reject the experiment if any crown rectangle still exceeds two percentage points, the two matte polarities disagree, moving vehicle edges gain history trails, or the extra taps harm pacing. This is a controlled shader variant.

### Surface-resolved bark light

The per-corner field blurs some shadows across broad scaffold triangles. Test sky-only diffuse irradiance, daylight bounce and direct sunlight on a second UV chart of the same posed wood, with authored bark maps on their original UVs. Use the same sky, sun, neutral-ground surroundings and exposure as the converged reference. Keep the native view-dependent GGX evaluation and reserve the existing mask and gray normalization for all nine tests. The 2,048-square control used 192 samples per texel. It approximates the broad rough specular return using the same local irradiance and Three.js's multiple-scattering response. [Lighting-component controls](media/oak-gate/surface-controls.csv) · [Backlit projection](media/oak-gate/surface-projection/back.csv)

The opaque native output reproduces the offline prediction to within 0.03 percentage point on the whole-tree masks. Adding ordinary screen-space GI moves backlit bark from −2.8% mean bias and 12.2% NMAE to −11.9% and 16.2%. These maps already include static occlusion and return. The paired control sets both subtraction and replacement to zero on this fully traced receiver. The wood retains its measured outgoing energy as an SSGI donor to its neighbors.

| Fixed fixture | Backlit bias / NMAE | Front-lit bias / NMAE | Overcast bias / NMAE |
| --- | ---: | ---: | ---: |
| Directional field, full wood | −34.3 / 40.2% | −17.8 / 27.9% | −24.9 / 34.2% |
| Surface transfer with ordinary SSGI | −11.9 / 16.2% | −5.2 / 12.5% | −8.7 / 12.8% |
| Receiver-corrected post-SSGI | −2.8 / 12.2% | +0.5 / 11.2% | −0.1 / 10.3% |
| Receiver-corrected native temporal resolve | −1.4 / 13.2% | −0.5 / 11.6% | −0.1 / 11.1% |

All nine bark regions in the neutral-ground control pass both numerical bounds. Backlit upper wood has the highest settled NMAE at 13.9%. The crown remains heavier and the projected ground shadow differs visibly. The separate street lighting and coverage gates stay open. [Matched images](media/oak-gate/surface-native/wood.jpg) · [Uncorrected SSGI](media/oak-gate/surface-native/atlas-composite/bark.csv) · [Receiver-corrected composite](media/oak-gate/surface-native/atlas-complete-composite/bark.csv) · [Actual temporal resolve](media/oak-gate/surface-native/atlas-complete-resolved/bark.csv)

The three packed RGB9E5 irradiance maps and UVs occupy approximately 21 MB compressed for the noon control. Test 1,024, 512 and 256-square box-filtered versions on the same nine regions. Accept only a representation that meets the same two bounds. The offline 1,024- and 512-square reductions both passed all nine masks, with maximum NMAE 11.31% and 11.62%. Lower Monte Carlo noise contributes to their improved projection. At 256, two masks failed and the highest NMAE was 16.62%. The smallest passing candidate for a native check is 512. Dynamic sun, wind, moving occluders and compression cost require separate street validation. [Backlit 512](media/oak-gate/surface-resolution/mip-2-back.csv) · [Front-lit 512](media/oak-gate/surface-resolution/mip-2-front.csv) · [Overcast 512](media/oak-gate/surface-resolution/mip-2-overcast.csv)

### Ordinary street donors

A clean checkout of e33af2d supplied the registered 42-second noon street, including all seven Fab fleet resources. The decoded source field begins 26424e72 and corresponds to release gzip 777f05ef. The export has 753 donor objects, 469 shared geometries, 273 physical materials and 129 decoded texture records. It includes the released wooded bank, workshop, terrain and vehicles. Residents, gulls, open water and vessels are recorded exclusions. The sky uses the separately registered native sky and sunlight. [Street manifest and excluded roots](media/oak-gate/street-donors/noon.json)

The Cycles importer removed the study’s neutral ground and matched both existing station meshes before excluding the duplicate wood and leaf geometry from the street donor package. Its transforms and four texture images agree exactly, and every wind-deformed vertex agrees within 1.91 µm. The imported additional donors account for 11,760,184 triangle instances. The first full 2,048-square street bake exhausted available commit memory during Cycles allocation and produced no valid transfer. [Street geometry registration](media/oak-gate/street-donors/noon-registration.json)

The ordinary street now has a native backlit/front-lit readback using that 512-square transfer and the original Fab fleet. All 8,447 backlit and 9,352 front-lit frozen bark pixels remain visible. In the backlit frame, post-SSGI mean wood luminance rises from 0.00929 on the release field to 0.01360 on the surface receiver. The front-lit settled value rises from 0.03394 to 0.04384. These figures measure how much the receiver changes the street. The independently converged street luminance remains the acceptance target. [Native street comparison](media/oak-gate/street-native/noon.jpg) · [Unscaled readbacks](media/oak-gate/street-native/readback.json)

### Registered street reference

Retain the same backlit and front-lit noon projections, time 42 and historical bark regions. Report all frozen pixels and the count that both independent Cycles object-ID buffers and the native wood-visibility control identify as wood through the street. Any intervening geometry remains visible in the beauty images. Score resolved wood separately on the shared subset; always report the frozen full-mask score too. For the gray normalization, place a horizontal 18% diffuse virtual card 0.55 m below the eye, covering the predeclared lower-left pixel box (16–47, 143–158). Render this crop separately. The card sees the production street's lighting and occluders; only primary rays can see it, and it is absent from every scored beauty capture. Reject a gray crop with any non-card primary hit or a change to the source camera, wind, geometry or weather across the paired experiment.

## Reproduction

The source geometry for this checkpoint is the released specimen captured with the [released oak procedure](RELEASED_OAK_LIGHT.md). Use copies of its three exported `scene.json` files, `geometry.bin` files and four decoded textures. Keep the original frozen intervention archive. The approximately 15 MB of tracked evidence includes registered masks, native-resolution video and linear error tables. Local EXR and GPU float archives are under `bench/results/oak-gate`.

```powershell
$oak = 'bench/results/oak-gate'
$frozen = 'bench/results/released-oak/frozen'
$matched = 'bench/results/released-oak/matched'
$media = 'docs/media/oak-gate'
$blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
python bench/transport/oak-gate-registration.py $frozen "$oak/fixtures"
python bench/transport/oak-gate-reference.py "$oak/fixtures" "$oak/references" --blender $blender --passes full --samples 256 1024
python bench/transport/oak-gate-reference.py "$oak/fixtures" "$oak/references" --blender $blender --lights back overcast --passes full --samples 2048
python bench/transport/oak-gate-reference.py "$oak/fixtures" "$oak/coverage-black-absorber" --blender $blender --lights back front overcast quarter --passes coverage
python bench/transport/oak-sprig-registration.py $frozen "$oak/leaves"
python bench/transport/oak-gate-reference.py "$oak/leaves/fixtures" "$oak/leaves/references" --blender $blender --lights leaf-1 leaf-2 leaf-3 --passes full
foreach ($light in 'back','overcast') {
  node --import tsx bench/transport/oak-field-bake.mjs "$oak/fixtures/$light" "$oak/directional/$light" --directional-cutout
}
python bench/transport/oak-gate-score.py $frozen $matched "$oak/directional" "$oak/references" "$media/registration" "$media/directional-converged" --converged
python bench/transport/oak-gate-coverage.py "$oak/directional" "$oak/coverage-black-absorber" $frozen "$media/directional-1024/coverage.csv"
python bench/transport/oak-sprig-score.py "$oak/leaves/leaves.json" "$oak/leaves/references" "$media/leaf-interiors" "$oak/closure-old" "$oak/sheet"
python bench/transport/oak-motion-score.py "$oak/motion" "$media/motion.json"
```

To capture each native variant, build with `node bench/transport/oak-study-build.mjs . OUTPUT /oak-released/` and serve the result and the production assets on loopback. Use `oak-field-native.mjs LOCAL_STUDY_URL FIXTURE_DIRECTORY OUTPUT_DIRECTORY back front overcast quarter`. Put the matching measured `field.bin.gz` and `field.json` in the output's back and overcast folders and put the generated leaf registration, or an empty JSON array, in `back/leaves.json`. Set `BIOTA_OAK_SHEET=0` to reproduce the previous leaf lighting and `1` for the reciprocal sheet. `BIOTA_OAK_MIP_CONTROL=1` includes the old hardware mip chain alongside fitted mips. The separate `oak-study-capture.mjs LOCAL_STUDY_URL OUTPUT crown-motion back` runs accept `BIOTA_OAK_SPRIG_MIP=raw` and `fitted`. The three leaf crops and crown-motion comparison used independent runs, with the original leaf lighting held fixed across both motion captures.

### Registered refinements for the backlit street

The untouched resolved street view contains atmospheric scattering. The raw surface and screen-space composite inspection paths explicitly clear the scene's fog, and the independent Cycles camera sees clear air. Keep the original settled image. For the optical control, use the exact release bundle, record the eight active horizon colours and extinction, remove only the atmosphere and repeat the 64-frame resolve with its original jitter sequence and all 64 SSGI phases replayed. Compare the two resolved frames and compute the expected airlight at each measured wood position. Treat the position-pass calculation as an approximation at subpixel boundaries. Judge the surface transfer against the matched clear-air camera and retain the original production output as a separate optical check.

The two restored whole-street 1,024-spp references give an average clear-air wood luminance of 0.01389. All 8,447 frozen backlit wood pixels remain visible. With identical jitter and SSGI sample sequences, native atmospheric scattering adds 0.00622 to mean luminance on the ordinary field; the predicted value from the recorded sectors and Cycles positions is 0.00624. The 512² receiver with screen replacement disabled adds 0.00607. This explains the difference between the ordinary settled and clear-air buffers on the registered trunk. [Measured and modeled airlight by region](media/oak-gate/street-native/backlit-air.csv)

| Backlit street, settled in matching clear air | Whole wood bias | Whole wood NMAE | Upper bias / NMAE | Lower bias / NMAE |
| --- | ---: | ---: | ---: | ---: |
| Production probe field | −28.8% | 44.5% | −34.8% / 49.1% | −25.6% / 42.0% |
| 512² surface receiver with ordinary SSGI | −8.4% | 22.5% | −12.4% / 25.2% | −6.3% / 21.0% |
| 512² surface receiver with its redundant screen contribution removed | +0.3% | 20.8% | −5.0% / 22.4% | +3.1% / 19.9% |

The independent seeds disagree by 0.16% in whole-wood mean and 0.24% on the gray card. Their per-pixel NMAE is 8.94% for the whole frozen wood region and 9.45% in the upper region, above the 5% reference convergence criterion. The estimates establish the direction of the bias; both the reference convergence and the receiver's 15% spatial-error criterion remain open. [Matched native and Cycles frames](media/oak-gate/street-native/backlit-1024.jpg) · [All registered rows and seeds](media/oak-gate/street-native/backlit-1024.csv) · [Scene, camera and lighting fingerprints](media/oak-gate/street-native/backlit-1024-seeds.json)

For the 4,096-spp backlit confidence check, retain both full 1,024-spp beauty frames. Test a camera-only opaque stop outside the **original** frozen bark mask plus a three-pixel guard; other camera directions terminate early, and all street donors keep their lighting and shadow participation. Reject this acceleration if its matched 16-spp control differs from the full frame in any exported channel on any frozen pixel. The full and restricted 16-spp controls matched bit-for-bit in all 43 EXR channels at every one of the 8,447 original wood pixels. The guard retains 15,588 sensor pixels. The gray crop is always rendered with the stop removed. [Full-frame equivalence receipt](media/oak-gate/street-native/aperture.json)

The measured 512² chart covers a median 0.086 texel per backlit display pixel. 99.81% of the 8,447 registered pixel footprints are smaller than one texel. A single atlas sample spans several screen pixels along both projected axes. Test the same surface chart at 2,048² and box-reduce it to 1,024² and 512². This brackets a median footprint of one texel per screen pixel. Preserve the original UV coordinates, quadruple the three-texel margin, retain the original 192 samples, seed and eight-bounce integrator, and keep all street donors. The independently baked 512² input remains a control. [Registered chart footprints](media/oak-gate/street-native/footprint-512.json) Reject an increase if spatial error fails to improve or it changes the accepted lighting context. The observed mean, absolute pixel error and existing per-region limits remain independent tests. The completed high-resolution bake has the exact normalized UV SHA and complete street content SHA of the registered inputs. The RGB9E5 packs occupy 26,539,409, 8,631,205 and 2,733,465 bytes at 2,048², 1,024² and 512² respectively. These are trial resources. [Channel fingerprints and storage](media/oak-gate/street-native/resolution-inputs.json)

### Reproduce the 512 street receiver

Create an independent checkout of the desired release with its licensed vehicle library installed. Build the diagnostics from that checkout and record the served JavaScript SHA-256. The street export does not distribute the library or its mesh data. Source files for the following commands are in `bench/transport`; `$oak` and `$blender` use the values above.

```powershell
$env:BIOTA_DONOR_EXACT='1'
node bench/transport/export-surround.mjs $releaseStudy "$oak/street-donors/noon" noon $bundleSHA
python bench/transport/oak-street-receipt.py "$oak/street-donors/noon" $releaseCheckout "$oak/street-noon.json"
& $blender -b -t 4 --python-exit-code 1 -P bench/transport/cycles_reference.py -- "$oak/fixtures/back" --output "$oak/street-512/back" --seed 17 --samples 192 --threads 4 --bounces 8 --cloud-spatial --cutout-aov --secondary-donors "$oak/street-donors/noon" --oak-street --oak-lightmap 512
python bench/transport/oak-pack-lightmap.py "$oak/street-512/back" "$oak/fixtures/back" "$oak/site/street-atlas/back"
```

The engine checks topology, weather, compressed map contents and the receiver UV set as it loads. The matched street mode additionally checks the release revision and the deployed light field. A separate directory must be used for each archived field, native capture and weather. Preparing the 512-square noon transfer succeeded on the full 11.76-million-triangle street. Its three maps and corner UVs occupy 1,115,281 bytes including the manifest. The source uses original photographic albedo and normal maps throughout. [512-square transfer inputs and channel hashes](media/oak-gate/street-donors/noon-512.json)

```powershell
$env:BIOTA_OAK_ATLAS='1'
$env:BIOTA_OAK_STREET_FIELD=$decodedFieldSHA
$env:BIOTA_OAK_CLEAR_MATCH='1'
node bench/transport/oak-field-native.mjs $streetReceiverStudy "$oak/fixtures" "$oak/street-native" back front
& $blender -b -t 4 --python-exit-code 1 -P bench/transport/cycles_reference.py -- "$oak/fixtures/back" --output "$oak/street-reference" --samples 1024 --threads 4 --bounces 8 --cloud-spatial --cutout-aov --secondary-donors "$oak/street-donors/noon" --oak-street --oak-street-views "$oak/fixtures/back" "$oak/fixtures/front"
python bench/transport/oak-street-score.py "$oak/street-reference" "$oak/street-native" "$media/registration" "$oak/street-errors.csv" --samples 1024
```

A native Blender cache of the 11.76-million-triangle street needs its generated lighting images serialized explicitly. The first backlit 1,024-spp attempt reloaded intact geometry and external textures, but its generated sky and spatial solar attenuation both returned zero at every texel. All 512 gray-card IDs were correct while the card and trunk had almost no incident light. This run was rejected before comparing renderer errors. The uncached UV-transfer bake evaluated both images in memory. The cache now stores the original 32-bit float values in compressed sidecars. When reloading it checks the source sky photo, registered lighting, image dimensions, color spaces and the post-upload pixel SHA-256. Restoring the saved lighting graph independently reproduced both fresh-import hashes. [Actual cached and restored sky and cloud data](media/oak-gate/street-native/lighting-cache.json)

Use `oak-street-air.py` to compare the measured fog-on/off pairs with recorded horizon sectors and `oak-atlas-sheet.py --stage resolved-clear` for the matched four-panel output. Both refer to the full saved street and its registered frozen cameras. The wood-only reference option retains supersampling across the entire original scoring mask.

For a saved world that predates the sidecars, regenerate them from its exact source lighting and public assets before using `--oak-street-from`. A direct render from the registered scene bypasses the cache. The outputs of standalone black-environment controls must stay in separate directories.

```powershell
& $blender -b -t 1 --python-exit-code 1 -P bench/transport/cycles_reference.py -- "$oak/fixtures/back" --public "$releaseCheckout/public" --output "$oak/cache-light-audit" --cloud-spatial --cutout-aov --oak-image-receipt "$oak/street-blend"
& $blender -b -t 1 --python-exit-code 1 -P bench/transport/oak-light-reload.py -- "$oak/street-blend" "$oak/fixtures/back" "$releaseCheckout/public" "$media/street-native/lighting-cache.json"
```

For the isolated 2,048-square readback, supply the same lightmap bake flags, omitting the street layout and secondary-donor arguments. Put the independently packed noon and overcast outputs in `atlas-transfer/back` and `atlas-transfer/overcast` below the study's serving root. Clear `BIOTA_OAK_STREET_FIELD` and use the ordinary registered `oak-field-native.mjs` cameras. The three views per lighting condition retain the original field, install the surface transfer with SSGI, and remove screen replacement only from that fully traced receiver. Compare both `--channel composite` and `--channel resolved` in `oak-gate-score.py`.
