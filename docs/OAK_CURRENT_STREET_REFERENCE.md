# Current street oak reference

The lower bark of the station oak receives less indirect light on the current street. Its mean reference luminance fell from 0.040301 to 0.036172, a 10.24% change. The tree geometry, materials, 40° camera, noon light source and 42 s wind pose match. The surrounding street changed. The two independent current Cycles renders meet the preregistered convergence limits in every bark region.

![Matched lower bark windows in the two street references, with combined and indirect diffuse light](media/oak-current-reference/registered-bark.png)

Both columns are offline Cycles references. They show the same 4,284 lower wood pixels at the same sRGB display transfer and exposure. Pixels outside the registered selection are gray. The earlier street uses the mean of two 1,024-spp seeds; the current street uses two 4,096-spp seeds. Values below are scene-linear Rec.709 luminance. [Per-pixel samples by seed and component](media/oak-current-reference/front-bark.csv.gz)

| Registered region | Pixels | Mean current Y | Relative difference between seed means | Normalized mean absolute difference between seeds |
| --- | ---: | ---: | ---: | ---: |
| Whole | 9,352 | 0.037676 | 0.038% | 2.689% |
| Upper, rows 0–89 | 5,068 | 0.038947 | 0.015% | 2.531% |
| Lower, rows 90–179 | 4,284 | 0.036172 | 0.067% | 2.891% |

The convergence limits are 1% for seed means and 5% for normalized per-pixel disagreement. The 18% gray card averaged 0.236389 and its seed means differed by 0.047%. All 512 pixels in each gray crop hit the card. A 16-spp full-camera control and the restricted camera gave identical values on all 43 EXR channels at every registered wood pixel before the high-sample runs. [Aperture equivalence](media/oak-current-reference/front-aperture.json) · [Two-seed results, normalizers and EXR hashes](media/oak-current-reference/front-reference-4096.json)

| Lower bark return | Earlier street | Current street |
| --- | ---: | ---: |
| Diffuse direct | 0.021298 | 0.021300 |
| Diffuse indirect | 0.012146 | 0.008713 |
| Glossy direct | 0.004281 | 0.004284 |
| Glossy indirect | 0.002576 | 0.001875 |
| Combined | 0.040301 | 0.036172 |

The reduction in diffuse and glossy indirect light accounts for the change within 0.000005 linear Y. The experiment does not identify a particular neighboring object as its cause. The current reference provides a target for runtime calibration. The 2,048² surface bake now uses these street inputs. The registered WebGPU comparison below measures the current field and the conventional 512² receiver against this reference. The earlier native lower-trunk result was 14.08% normalized mean absolute error before temporal reconstruction and 15.64% after it, against a 15% limit on the earlier street. [Historical receiver and gates](OAK_STREET_RECEIVER_COMPARISON.md)

## Scene and pose identity

The source revision is `ed73a172881c608efd596c00f3d323b45a15834b`. The deployed runtime bundle hash starts `35883e95`. A clean diagnostic entry from the same revision exposes the scene export and material baking helpers; its bundle starts `ceba80f9`. All 15 tested resource hashes matched across the deployment and diagnostic entry, including the fleet, bark, sprigs and irradiance field. Both current tree exports reproduced their previous 6,024,000-byte geometry buffer and four decoded maps exactly. All original 9,352 front and 8,447 back wood pixels remain visible in the current native removal controls. [Served inputs](media/oak-current-reference/http-materials.json) · [Frozen cameras, geometry, maps and coverage](media/oak-current-reference/registration.json)

The clean street export contains 749 objects, 465 shared geometries, 274 materials and 141 texture records. Its accepted content hash starts `4e9f09b7`. The earlier exporter left two posed driver forearms in their bind pose. The corrected exporter reads the two positions and normals from the frozen pose and verifies them against Three’s joint palette. Out of 2,591 files, 2,586 matched exactly. The four changed geometry arrays contain the two arms' positions and normals; the fifth change is the donor manifest. The maximum displacement from bind pose is 1.325 mm and maximum palette position discrepancy is 2.64 µm. The import uses 12,355,727 donor triangle instances and retains the source's recorded omissions. Both generated lighting images matched their decoded hashes and contained nonzero light. [Donor and fleet receipt](media/oak-current-reference/donor-receipt.json) · [Pose and file comparison](media/oak-current-reference/pose-proof.json) · [Sky, cloud and world hashes](media/oak-current-reference/world-integrity.json)

## Current receiver packing

The 2,048 × 2,048 irradiance bake used 192 Cycles samples per texel and the same donor manifest, field, geometry and chart as the registered camera experiment. Both candidate packages keep all 93,336 UV corners byte-for-byte. The conventional package averages sunlight, sky and bounce into separate 512² RGB9E5 maps. The split package uses three 256² RGB9E5 maps and a 1,024² R16F solar luminance texture. Local solar chromaticity comes from the coarse solar map.

| Package | Raw coefficient bytes | Gzip coefficient bytes | Delivered bytes including UVs and manifest |
| --- | ---: | ---: | ---: |
| Conventional | 3,145,728 | 2,372,839 | 2,733,160 |
| Split sunlight | 2,883,584 | 1,673,429 | 2,035,720 |

At high-resolution texel centers, all 370,760 fully unlit source texels reconstructed exactly black. R16F rounded 91,190 faint positive values to zero. The largest lost luminance was 0.0000000298, and together they account for 0.00000147% of source solar energy. One positive scalar texel used the source sun chromaticity because the coarse map rounded to black; its luminance was 0.0000000596. These are coefficient checks. The table below measures the conventional receiver on the registered front view. The split study below validates its static front capture. [Packing, hashes and errors](media/oak-current-reference/packed-receipt.json)

## Native front-lit bark

![Same lower oak in the current field, the conventional surface receiver and Cycles](media/oak-current-reference/native-front.png)

The three panels show scene-linear luminance with the same sRGB display conversion. The 2× nearest-neighbor enlargement retains the original 320 × 180 sensor samples. The field and surface receiver were both captured from the current street on native AMD WebGPU with the same tree, 42 s pose, camera, field and full vehicle configuration. The 512² receiver replaces diffuse transport once and retains the filmed scene's temporal resolve. The front-light acceptance uses settled clear air to match the offline camera. Numbers are relative to the mean reference luminance in each registered wood region. [Numerical results, source, module, camera and phases](media/oak-current-reference/native-front.json) · [Paired per-pixel linear samples](media/oak-current-reference/native-front-bark.csv.gz)

| Region | Field mean bias | Field normalized absolute error | 512² mean bias | 512² normalized absolute error |
| --- | ---: | ---: | ---: | ---: |
| Whole | −22.90% | 31.91% | −0.66% | 14.22% |
| Upper | −20.98% | 29.08% | −1.84% | 13.16% |
| Lower | −25.34% | 35.52% | +0.84% | **15.57%** |

The lower-trunk mean recovered, but its error exceeded the preregistered 15% limit by 0.57 percentage points. Before temporal reconstruction, the centered opaque sample had 14.75% normalized absolute error. Averaging the opaque samples at all 64 native jitter phases using equal weights raised that to 15.36%. The final clear-air resolve reached 15.57%. The footprint itself therefore crosses the acceptance threshold. Its average uses the renderer's sampling sequence and a uniform filter. It does not reproduce exposure-weighted history, neighborhood clipping or the independent Cycles sample positions. No production receiver change follows from this one front-lit camera.

The first mixed-resolution binding attempted to use seventeen sampled textures in one fragment stage. The logical WebGPU device permits sixteen. That attempt produced no score. The array layout below fits the same logical limit.

## Split sunlight on the same front-lit trunk

![Current field, uniform receiver, split sunlight and current Cycles reference](media/oak-current-reference/split-front.png)

The two receiver variants ran from one WebGPU module on the RX 7800 XT. They used the same coefficients described above, with finer spatial detail in the split variant’s direct sunlight. The study packs the three co-sized RGB9E5 maps into one 2D-array texture and keeps the higher-resolution scalar sunlight in a second texture. Every source word is preserved when the three layers are stacked. Shadow interpolation remains bilinear and brightness gains remain fixed. Both pages completed on the normal logical device. In the repeated field control, albedo, opaque, composite and settled clear luminance matched exactly on all 9,352 wood pixels. [Control identities and all stage scores](media/oak-current-reference/split-front.json) · [Registered pixel luminances](media/oak-current-reference/split-front-bark.csv.gz)

| Region | Ordinary field error | Uniform 512² error | Split sunlight error | Split mean bias |
| --- | ---: | ---: | ---: | ---: |
| Whole | 31.91% | 14.22% | 12.50% | −1.42% |
| Upper | 29.08% | 13.16% | 11.84% | −2.26% |
| Lower | 35.52% | 15.57% | 13.35% | −0.35% |

The mixed-resolution receiver passes the 15% absolute-error and 10% mean-bias limits in all three regions of this registered front view. Its lower-trunk error was 12.22% for the centered opaque sample and 12.98% for the equal-weight 64-phase footprint before the final 13.35% resolve. The conventional receiver’s increase from 14.75% to 15.57% includes 0.59 percentage points on the 2,585 pixels more than five pixels inside the wood boundary. The 437 pixels within two pixels of that boundary contributed 0.02 points. The per-pixel improvement extends into the trunk.

These stationary noon captures use the tree pose at 42 s. Overcast needs a separately matched street/sky export, bake, converged references and native controls. Baked solar energy is tied to the measured sun direction and frozen wind geometry. Before use in the street, test the changing sun and moving-tree shadow registration, a neighboring camera and a warmed, matched native driving orbit with CPU frame intervals, GPU elapsed span and pass timings. The study adds four light lookups across two texture bindings; its 25.5% reduction in delivered bytes from the conventional package does not measure frame cost.

## Opposite-side backlit control

![Current field, uniform receiver, split sunlight and Cycles on the backlit lower trunk](media/oak-current-reference/split-back.png)

The camera moved to the opposite side of the same oak. The noon street, tree, bark, sunlight, coefficients and exposure match the front-lit test. The upper and lower masks contain 3,144 and 5,303 wood pixels. All 43 EXR channels matched the full camera at all 8,447 registered pixels with the camera stop in place. Two independent 4,096-spp seeds disagreed by 4.59%, 4.90% and 4.42% in whole, upper and lower normalized mean absolute error. Mean differences were at most 0.038%. The 18% gray target returned 0.092393 mean linear luminance. [Camera aperture equivalence](media/oak-current-reference/back-aperture.json) · [Seeds, normalization and reference hashes](media/oak-current-reference/back-reference-4096.json)

| Backlit region | Ordinary field error | Uniform 512² error | Split sunlight error | Split mean bias |
| --- | ---: | ---: | ---: | ---: |
| Whole | 41.15% | 13.12% | 12.52% | −1.95% |
| Upper | 43.73% | 13.83% | 13.45% | −2.43% |
| Lower | 39.74% | 12.73% | 12.02% | −1.70% |

The split receiver retained the backlit result while improving the front-lit lower bark. All six noon regions now meet the limits in two opposing fixed cameras. The conventional receiver also passed the three backlit regions. The repeated ordinary field produced exactly equal masked luminances for albedo, opaque, composite and settled clear. These measurements still describe one oak and a frozen sun, sampling footprint and wind pose. [Native module, phase controls and regional metrics](media/oak-current-reference/split-back.json) · [Paired per-pixel luminance](media/oak-current-reference/split-back-bark.csv.gz)

## Overcast reference on the same street revision

The registered overcast experiment uses a separate posed street export from `ed73a17`. The wind displaces trunk vertices by 5.15 cm median and 10.79 cm maximum from the noon pose. The overcast sky uses a different HDR image and rotation, with solar irradiance 0.45 and sky radiance 0.83. The street’s 24 affected rasterized material-response buffers and five changed world transforms are included in the independent overcast donor. The full private fleet, three close pickup panels, four oak maps and decoded irradiance-field hash were verified for the export. [Registered tree and camera](media/oak-current-reference/overcast-registration.json) · [Donor package](media/oak-current-reference/overcast-donor.json) · [Changed weather inputs](media/oak-current-reference/overcast-donor-difference.json) · [Served sky and field](media/oak-current-reference/overcast-http.json)

The saved Cycles world contains the weather-specific decoded sky and cloud attenuation. Their float payloads were verified after writing. All 43 channels at the 8,440 registered wood pixels matched between the full and stopped camera at 16 spp. Both high-sample references then used four CPU threads, 4,096 samples, eight bounces and independent seeds 17 and 83. [World lighting identity](media/oak-current-reference/overcast-world.json) · [Aperture equivalence](media/oak-current-reference/overcast-aperture.json) · [Independent seeds, exposure control and EXR hashes](media/oak-current-reference/overcast-reference-4096.json)

| Overcast region | Pixels | Mean reference luminance | Relative seed-mean difference | Normalized absolute difference between seeds |
| --- | ---: | ---: | ---: | ---: |
| Whole | 8,440 | 0.019160 | 0.096% | 3.907% |
| Upper | 3,123 | 0.016039 | 0.081% | 4.309% |
| Lower | 5,317 | 0.020994 | 0.103% | 3.727% |

The weather-specific reference passes the 1% seed-mean and 5% normalized per-pixel agreement checks in every region. The overcast native receiver must use coefficients traced from this overcast world.

## Overcast receiver result

![Overcast lower wood in the current field, conventional receiver, split receiver and Cycles](media/oak-current-reference/split-overcast.png)

| Overcast region | Ordinary field error | Uniform 512² error | Split sunlight error | Split mean bias |
| --- | ---: | ---: | ---: | ---: |
| Whole | 35.50% | 12.50% | 12.55% | −0.61% |
| Upper | 39.37% | 15.31% | **15.23%** | −2.04% |
| Lower | 33.77% | 11.24% | 11.34% | +0.04% |

With 256² sky in both weather banks, the split receiver passes eight of the nine fixed noon and overcast checks. On the 3,123 upper overcast wood pixels it misses the 15% error limit by 0.23 percentage points. Those pixels already have 15.45% error at the centered opaque sample, then 15.12% in the equally averaged 64-sample footprint. The repeated ordinary-field control differed by at most 0.00001257 scene-linear luminance in the settled upper pixels and 0.0000251% on average relative to the regional mean. The other repeated upper buffers agreed exactly. The two weather-specific packages occupy 1,999,001 and 2,707,521 delivered bytes for the split and conventional receiver. [Stage results and controls](media/oak-current-reference/split-overcast.json) · [Registered pixels](media/oak-current-reference/split-overcast-bark.csv.gz) · [Weather package and coefficient checks](media/oak-current-reference/overcast-packed.json)

Distance to the common centered wood silhouette separates two error regimes. The 728 upper samples within two pixels of the boundary average 17.29% settled error. The next 933 samples two to five pixels away average 16.97%. The 1,462 samples deeper than five pixels average 13.09%. All three use the same upper-region normalizer. These groups describe proximity to the silhouette. They cannot assign the observed error to a particular leaf, material, subpixel coverage or lighting term.

A CPU reconstruction of packed sky-plus-bounce diffuse radiance agrees with the actual native channel within 0.0522% of mean upper-bark luminance. In centered, diffuse-only substitutions that preserve the measured native glossy return, changing the pigment to the camera-integrated Cycles albedo lowers total error from 15.45% to 14.16%. Changing only the sky chart from 256² to 512² lowers it to 14.48%, 1,024² gives 14.22%, and the raw 2,048² gives 14.36%. Changing only bounce to the raw 2,048² increases error to 16.18%. The substitutions preserve the original luminance scale. These are diagnostic sampling experiments; they do not qualify a new native receiver. Native roughness averages 0.991, compared with 0.944 for the Cycles material AOV. The native channel includes Three’s geometric roughness adjustment. The available Cycles normal channel cannot isolate bark normal-map filtering from geometry. [Substitutions and per-region differences](media/oak-current-reference/overcast-residual.json)

## Weather-specific sky resolution

![Same upper wood with the ordinary field, 256² and 512² overcast sky, and Cycles](media/oak-current-reference/sky512-overcast.png)

Increasing just the overcast sky from 256² to 512² brings the 3,123 upper pixels within the locked 15% error limit. The captured camera, cloud field, wind geometry, Cycles seeds, 1,024² solar intensity, 256² solar chromaticity and 256² bounce texture stay fixed. The two arms used the same new WebGPU module. Their ordinary field controls gave identical masked albedo, opaque, composite and final luminance across all 8,440 pixels. The two noon views continue to use the previously verified 256² sky bank. [Native results and sample phases](media/oak-current-reference/sky512-overcast.json) · [Paired scene-linear luminance](media/oak-current-reference/sky512-overcast-bark.csv.gz)

| Overcast region | 256² sky error | 512² sky error | 512² mean bias | Margin below the 15% error limit |
| --- | ---: | ---: | ---: | ---: |
| Whole | 12.55% | 11.90% | −0.79% | 3.10 points |
| Upper | 15.22% | 14.26% | −2.36% | 0.74 points |
| Lower | 11.34% | 10.84% | −0.08% | 4.16 points |

For upper wood, the centered opaque, 64-phase equal-weight footprint and settled clear errors are respectively 14.45%, 14.17% and 14.26%. The weather-specific strategy therefore meets both static error bounds in all nine regions across front light, back light and overcast. The noon bank and original noon entry retain their previous hashes. The static receiver remains a study. The follow-up checks ordinary-field fallback, settled blend weights and a warmed station orbit. The temporal return reproduces the static reference when previous wind is settled. Wind-aligned dynamic shadow accuracy remains open. [Fallback and orbit cost](OAK_TRANSITION_AND_COST.md)

A geometric coverage control casts 64 regular subpixel samples through the exported wood and photographic sprigs. Of the 3,123 upper pixels, 86 have mixed wood coverage. In the 256² run these average 44.14% settled error with the region’s normalization. The other 3,037 fully wood samples still average 14.41%. Mixed boundaries contribute disproportionately, and the finer sky also improves the fixed-region result without changing geometry. The coverage control uses the top-resolution alpha image and the two oak meshes. The GPU texture footprint, full-street occluders and Cycles pixel kernel can affect individual boundaries differently. [Tree coverage results](media/oak-current-reference/upper-coverage.json)

The new overcast package occupies 2,629,894 delivered bytes, an additional 630,893 bytes over the earlier 1,999,001-byte overcast package. Its UVs, scalar sunlight, sun chromaticity and bounce files are byte-identical to that earlier package. The receiver uses three texture bindings: a 512² RGB9E5 sky map, one two-layer array for the smaller RGB9E5 maps, and the R16F solar intensity. The A/B completed within the ordinary logical device limits. [Channel checks and byte totals](media/oak-current-reference/sky512-receipt.json)

Build the same registered overcast package using `oak-pack-split.py CHART FIXTURE FIELD_GZ OUTPUT --sky-size 512`. The packer requires overcast when using the larger sky. Apply the separately archived shader to a clean `ed73a17` study copy as described below. This produced the test bundle SHA-256 `7b7201087e0021bc41e5f6918e3700bd6fd303b41340808e3817b128903f957a`. Run the matched pages using the existing 256² split package as the baseline and the 512² overcast sky package as the candidate. Score with `--view overcast --split --sky-test`. [Exact larger-sky study shader](media/oak-current-reference/array-sky512.patch)

### Reproducing the array study

The exact receiver edit is archived as a unified diff against `ed73a17`. Apply it to a separate copy of the release’s original oak study shader. Set `BIOTA_OAK_RECEIVER_OVERLAY` to the absolute path of that patched shader and run the build from the clean release checkout. The ordinary entry is independent of the study. With the local licensed assets staged, this reproduced the tested study module SHA-256 `f3b22cfa27a4a70c91db57be21d2cf877f29ea4f7827d2b5904f300b47f11e62`. [Archived study shader patch](media/oak-current-reference/array-receiver.patch)

```powershell
git -C $overlay apply "$tools/docs/media/oak-current-reference/array-receiver.patch"
$env:BIOTA_OAK_RECEIVER_OVERLAY="$overlay/bench/transport/oak-atlas-control.ts"
Push-Location $clean
node "$tools/bench/transport/oak-study-build.mjs" $clean "$servingRoot/oak-field-street" /oak-field-street/
Pop-Location
```

For overcast, export the full street with `BIOTA_DONOR_EXACT=1` and `export-surround.mjs ... overcast`. Run the same donor-receipt command as below and capture the registered oak using `oak-study-capture.mjs LOCAL_STUDY_URL RUN/frozen lighting overcast`. Run `oak-current-register.py` with `--views overcast`, then `python bench/transport/oak-current-specimen.py RUN` to prepare the traced fixture in `RUN/registered/overcast`. Use that fixture for the world, aperture, reference and chart. Its indexed wood chart can use the noon UVs through `--oak-chart-from`. The camera integration, generated sky/cloud light and coefficients are weather-specific. Pass `--view overcast` to the convergence and native score tools.

For back light, repeat the full-camera aperture control with the registered back camera and its wood mask. Render seeds 17 and 83 at 4,096 spp from the saved noon world. Pass `--view back` to `oak-current-reference-summary.py` and the comparison scorer and select `back` in the native harness. The same noon coefficient package serves both views.

For both runs use the native capture settings below, including the registered field, full current donors and application detail configuration. Set `BIOTA_OAK_ATLAS_DIR` to the unpacked uniform package on the first run and the unpacked split package on the second. Point `BIOTA_OAK_PHASE_REFERENCE` on the second run to the first run’s `front/native.json`; both must use the exact same build. Supply each output’s registered `back/field.json` and `back/field.bin.gz` before capture. With two output directories `PAIR/native-baseline` and `PAIR/native-split`, run `python bench/transport/oak-current-native-result.py RUN FRONT_BARK_MASK REPORT --native-directory PAIR --split`.

## Reproduction

Use a clean checkout at the source revision with the local licensed fleet. Build and serve the `/oak-field-street/` entry using the released oak procedure. The output of the tools runs into a separate directory; keep the clean donor checkout free of changes while Vite evaluates provenance. Use the capture/export tools from this documentation revision with that clean served URL. The reference setup below takes an empty `$run`, the clean checkout `$clean`, the contributor tools `$tools`, the old fixture directory `$old`, and the full path to Blender 5.2.1 `$blender`. [Study entry setup](RELEASED_OAK_LIGHT.md)

```powershell
$env:BIOTA_DONOR_EXACT='1'
$sha='ceba80f915232e3be022c1b4eaebe071dd2423a3eeb9d48b154c00342dffcfee'
$field='1f5bdd09a3e6b43971379524920719457a9a486900eb26b86a7c0fc43ee84d33'
$mask="$tools/docs/media/oak-gate/registration"
node "$tools/bench/transport/export-surround.mjs" $url "$run/donors/noon" noon $sha
python "$tools/bench/transport/oak-street-receipt.py" "$run/donors/noon" $clean "$run/donor-receipt.json"
node "$tools/bench/transport/oak-study-capture.mjs" $url "$run/frozen" lighting back front
python "$tools/bench/transport/oak-current-register.py" $old "$run/frozen" $mask "$run/registration.json" --field-sha256 $field

$common=@('-b','-t','4','--python-exit-code','1','-P',"$tools/bench/transport/cycles_reference.py",'--',"$run/frozen/back",'--public',"$clean/public",'--threads','4','--bounces','8','--cloud-spatial','--cutout-aov','--secondary-donors',"$run/donors/noon",'--oak-street')
& $blender @common --output "$run/import" --oak-street-cache "$run/world"
$view=@('--oak-street-from',"$run/world",'--output',"$run/reference",'--oak-street-views',"$run/frozen/front")
& $blender @common @view --samples 16 --oak-street-seeds 17
& $blender @common @view --samples 16 --oak-street-seeds 17 --oak-street-mask "$mask/front-bark.png"
python "$tools/bench/transport/oak-aperture-check.py" "$run/reference" "$mask/front-bark.png" "$run/front-aperture.json" --light front
foreach($seed in 17,83){
    & $blender @common @view --samples 4096 --oak-street-seeds $seed --oak-street-mask "$mask/front-bark.png"
}
Set-Location $tools
python bench/transport/oak-current-reference-summary.py $run --historical "$historicalReference/front"
python bench/transport/oak-current-reference-figure.py "$historicalReference/front" "$run/reference/front" "$mask/front-bark.png" "$run/report"
```

To regenerate the native table, supply `BIOTA_OAK_ATLAS=1`, `BIOTA_OAK_CLEAR_MATCH=1`, `BIOTA_OAK_STREET_FIELD` equal to the decoded field SHA-256, `BIOTA_OAK_ATLAS_DIR` set to the registered packed uniform receiver, `BIOTA_OAK_SOLAR_DIAG=1` and `BIOTA_OAK_JITTER_MEAN=1`. Run `oak-field-native.mjs LOCAL_STUDY_URL FROZEN_CASES RUN/native-baseline front` after preparing the registered field receipt in `RUN/native-baseline/back`. Run `python bench/transport/oak-current-native-result.py RUN FRONT_BARK_MASK REPORT` using the two independent 4,096-spp references under `RUN/reference`.

The full EXRs, private vehicle source and saved Blender world remain local. The compressed public CSV contains the x/y sensor position and all four samples for combined, direct diffuse, indirect diffuse, direct glossy and indirect glossy luminance.
