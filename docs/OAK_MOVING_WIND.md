# Station oak at a second wind phase

At 43 s the photographed oak's wood corners have moved a median 24.6 mm from their registered 42 s positions. Its leaf corners have moved a median 26.6 mm. An independent calculation from the indexed rest mesh and wind field predicted the SHA-256 of the complete 6,024,000-byte native geometry export. Both poses matched exactly. The camera, skylight, sun, four material images and the 4,518,048 bytes outside the two position attributes also matched. The separate full-street export captured 297 changed object matrices across the same 749 objects.

![The same 32-pixel square at the two wind phases with wood gained and lost highlighted](media/oak-current-reference/wind/phase-silhouette.png)

| Registered sensor region | Pixels | Wood at 42 s | Wood at 43 s | Gained | Lost |
|---|---:|---:|---:|---:|---:|
| Full 320 × 180 sensor | 57,600 | 12,499 | 12,458 | 399 | 440 |
| Fixed bark comparison | 8,440 | 8,440 | 8,437 | 0 | 3 |
| Independent 32 × 32 shutter tile | 1,024 | 516 | 523 | 11 | 4 |

The tile spans columns 264–295 and rows 56–87. It contains 415 pixels of the historic high-confidence bark region and 516 pixels of visible bark in the original native camera. The future radiance comparison retains all 8,440 fixed samples, including the three that changed coverage. The image above measures where wood appears. The comparison of light reaching those surfaces awaits an independent Cycles rendering of the new full street.

| Geometry package | 42 s SHA-256 | 43 s SHA-256 |
|---|---|---|
| Hero mesh | 6b8e7c9e29457f2f51d45e6555e4cd665d5034a3952713c919e310663cd15f88 | 9437914dd958439e84b0b7e736e84ff3e1c9cdd531e1c3e6fde988679e1e79fa |
| Full street and material donor | 230eb724f69c8e17cae271d3517fec57a7d8e3a83bb06d35cfda76e92a04d239 | d33e09b98f879ebbfdddf46934707e52e999e54bb1362b38c271e16b50b3b16b |

Both captures use ordinary release source ed73a172881c608efd596c00f3d323b45a15834b and decoded lighting field 1f5bdd09a3e6b43971379524920719457a9a486900eb26b86a7c0fc43ee84d33. The dedicated 43 s diagnostic bundle is 30dabff6fbedec683dceaeb3478749ae005b11bfe84faa5f928245414696ea76. The receipt also records the manifests, input digests and camera equality. The full local exports include the private licensed fleet. [Download the input and coverage receipt](media/oak-current-reference/wind/phase-inputs.json).

## Reproduction

Use a separate local harness with the source checkout at ed73a17. Copy the following original files under bench/transport to their harness names, then apply the archived export patch in that harness. The 43 s diagnostic explicitly samples the current atmosphere clock. The receiver overlay also enables the previously tested chart attachment. Run Vite with the clean release checkout as the current working directory so its Git provenance resolves to ed73a17. [Download the harness patch](media/oak-current-reference/wind/phase-export.patch).

| Original file | Harness copy |
|---|---|
| oak-study.ts | .oak-timed-study.ts |
| oak-study-build.mjs | .oak-timed-build.mjs |
| oak-study-capture.mjs | .oak-timed-capture.mjs |
| export-surround.mjs | .oak-timed-export.mjs |
| oak-atlas-control.ts | .oak-transition-overlay.ts |

Regenerate the prediction before capturing the new phase. Set BIOTA_DONOR_EXACT=1 and BIOTA_OAK_POSE_SECONDS=43 for the donor exporter and camera study. Provide the verified module SHA to the donor command. Use the ordinary V2 street and the same overcast medium-distance oak camera as the registered static comparison.

```powershell
python bench/transport/oak-wind-preregister.py $priorRun $phaseRun
node $harness/bench/transport/.oak-timed-export.mjs $studyUrl $donorDirectory overcast $moduleSHA
node $harness/bench/transport/.oak-timed-capture.mjs $studyUrl "$phaseRun/frozen" lighting overcast
python bench/transport/oak-street-receipt.py $donorDirectory $cleanRelease "$phaseRun/donor-receipt.json"
python bench/transport/oak-wind-register.py $phaseRun $priorRun --module-sha $moduleSHA
python bench/transport/oak-wind-inputs.py $priorRun $phaseRun $evidenceDirectory
```

The next stages hold the current and preceding vegetation clocks at 43 s, repeat the native shutter until its readbacks agree, and compare the 42 s chart against two independent 4,096-sample, eight-bounce references for the 43 s scene. A three-pixel guard sends 1,444 primary pixels through the shutter tile and 15,565 through the full bark mask. The remaining full-street BVH and all secondary light paths are required. The resource guard checks free physical memory and free commit at 300 ms intervals and enforces 9 GiB at admission and 1 GiB while rendering. The nine accepted static regions keep their earlier registration. [Static oak reference](OAK_CURRENT_STREET_REFERENCE.md) · [Previous-wind shutter control](OAK_TRANSITION_AND_COST.md).

## Native shutter and moving shadows

Three independent WebGPU pages rendered the same 43 s pose. On all 8,440 fixed bark pixels, the ordinary clear-air color and the chart's clear-air color reproduced exactly across their two held runs. The maximum measured motion in the separate 32 × 32 tile was 0.00044 sensor pixels in the ordinary street and 0.00041 with the chart attached. The scene velocity buffer itself reproduced bit for bit.

![The moving oak at the fixed camera with the ordinary renderer, the 42-second solar chart, and the same study using live sun shadows](media/oak-current-reference/wind/native/native-light.png)

Replacing only the stored solar term with the live cascaded sun shadows raised mean clear-air bark luminance by 2.01% across the fixed set. The normalized mean absolute change was 4.13%. Both paths use the same 512² overcast sky and signed bounced-light inputs. These values measure sensitivity to the sun-shadow source at 43 s. Independent physical accuracy remains open until the full 43 s street is rendered in Cycles.

| Registered region | Pixels | Held solar mean Y | Live solar mean Y | Mean change | Normalized absolute change |
|---|---:|---:|---:|---:|---:|
| Fixed bark | 8,440 | 0.01905 | 0.01943 | +2.01% | 4.13% |
| Upper bark | 3,123 | 0.01576 | 0.01598 | +1.44% | 5.97% |
| Lower bark | 5,317 | 0.02098 | 0.02145 | +2.26% | 3.31% |
| Full shutter tile | 1,024 | 0.06089 | 0.06098 | +0.15% | 0.69% |

### First-view atmospheric repeat failed

In the ordinary street's first atmospheric readback, 693 of 1,024 tile pixels reproduced exactly. The largest channel change was 0.00951 in blue on a leaf at sensor (276, 70). Within the tile's 523 current wood pixels, the largest RGB-channel change was 0.000733. The entire tile's albedo, sky, diffuse, opaque, velocity and clear-air readbacks reproduced exactly. The chart's later atmospheric readback also matched on every tile pixel. All three pages recorded the same camera, weather, cascades, jitter registration and 64-sample SSGI phase sequence. Oak leaves account for 59.9% of absolute luminance change across the tile, wood for 7.1% and the remaining scenery and sky for 33.0%. A fitted uniform image translation explains 0.73% of squared luminance error. The cause of this first-view temporal difference remains unresolved.

[Native summary and channel controls](media/oak-current-reference/wind/native/native-shutter.json) · [Raw atmospheric RGBA samples](media/oak-current-reference/wind/native/atmospheric-tile.csv.gz) · [Raw clear-air RGB and velocity samples](media/oak-current-reference/wind/native/native-tile.csv.gz). [First held receipt](media/oak-current-reference/wind/native/held-first.json.gz) · [Repeat receipt](media/oak-current-reference/wind/native/held-repeat.json.gz) · [Live-sun receipt](media/oak-current-reference/wind/native/live-sun.json.gz) · [Strict shutter check](media/oak-current-reference/wind/native/held-shutter.json.gz).

The native field driver starts at the verified 42 s bank, advances the whole street twice to 43 s, authenticates the measured geometry against the independent prediction, and reads the production scene pass's velocity attachment. Reproduce it by applying the decompressed field-driver patch to a copy of ed73a17's oak-field-native.mjs named .oak-moving-field.mjs. Use the same 512² sky package and the BIOTA_OAK_STREET_FIELD and BIOTA_OAK_CLEAR_MATCH settings from the accepted static study. For both repeat arms supply the first native receipt through BIOTA_OAK_PHASE_REFERENCE. Enable BIOTA_OAK_LIVE_SUN only for the independent live-sun arm. Run oak-wind-shutter.py to apply the strict shutter comparison, then oak-wind-native-summary.py to reproduce the scoped results even when that strict comparison fails. [Native field-driver patch](media/oak-current-reference/wind/native/field-native.patch.gz).

### Checking the first-view difference against geometry

Two older pairs of captures at 42 s reproduce the first-view difference in the ordinary material path. They changed 315 and 328 atmospheric pixels in the same 1,024-pixel tile while reproducing every clear-air and opaque pixel. The two signed luminance-error patterns correlate at 0.9982. Each pair recorded its own matching SSGI schedule.

The overcast camera points above the horizon throughout this tile, from 5.01° to 12.29° including a half-pixel guard. The fog equation uses the same eight recorded horizon samples and extinction coefficient of 0.002 per metre in all three 43 s runs. At sensor (276, 70), removing the oak leaves leaves the native albedo attachment empty. Inverting the fog equation on the measured, resolved clear-air and atmospheric colors gives the effective optical distances below. Temporal filtering and subpixel coverage can mix samples in that result.

| Ordinary comparison | Independent geometric distance | First atmospheric page, RGB range | Comparison page, RGB range |
|---|---:|---:|---:|
| 42 s, original chart pair | 4.502 m | 4.32–4.45 m | 15.30–16.77 m |
| 42 s, higher-resolution sky pair | 4.502 m | 4.33–4.47 m | 15.28–16.77 m |
| 43 s, held repeat | 4.505–4.509 m | 4.32–4.47 m | 14.48–15.60 m |
| 43 s, third ordinary opening | 4.505–4.509 m | 4.32–4.47 m | 4.32–4.47 m |

At 42 s the independently exported Cycles surface position identifies an oak leaf 4.502 m from the eye. At 43 s the center ray and all 31 release jitter offsets intersect the first geometric leaf between 4.505 and 4.509 m. Every intersected oak sheet along these rays lies within 9.60 m. The nearest sheet's base-level bilinear alpha stays between 0.994 and 1.000. Native anisotropic mip filtering adds a separate footprint.

An older same-page sequence retained the material as well as the camera and clock. After the first 64-frame epoch, repeating the same epoch changed 818 atmospheric tile pixels with the ordinary material and 832 with the chart attached. Opaque light, diffuse light, albedo and native velocity reproduced throughout the tile. All epochs started at jitter index zero and ended at index two. Returning to the settled camera later reproduced the second atmospheric epoch on every pixel for both materials.

That order test narrows the discrepancy to state carried into or through the first atmospheric epoch. It includes diagnostic renders between epochs. Separating the effect of warming the camera from toggling fog during those diagnostics requires first-epoch history, actual projection offsets and intermediate resolve captures. The project retains the original failed gate. [Archived order controls, independent geometry and optical-distance calculations](media/oak-current-reference/wind/native/first-atmosphere.json).

The next native experiment registers independent warmup and fog-toggle interventions. Its first cold arm reached the 1 GiB system commit guard before the page became ready. The shader readers compiled offline and the browser attempt produced no new oak samples. [Native interruption](media/oak-current-reference/wind/native/cold-keep-memory.json)

```powershell
python bench/transport/oak-first-atmosphere.py $phaseRun $priorRun $threeTraaSource $resultJson
```
