# Current front-lit street oak reference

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

At high-resolution texel centers, all 370,760 fully unlit source texels reconstructed exactly black. R16F rounded 91,190 faint positive values to zero. The largest lost luminance was 0.0000000298, and together they account for 0.00000147% of source solar energy. One positive scalar texel used the source sun chromaticity because the coarse map rounded to black; its luminance was 0.0000000596. These are coefficient checks. The table below measures the conventional receiver on the registered front view. The split encoding still needs native validation. [Packing, hashes and errors](media/oak-current-reference/packed-receipt.json)

## Native front-lit bark

![Same lower oak in the current field, the conventional surface receiver and Cycles](media/oak-current-reference/native-front.png)

The three panels show scene-linear luminance with the same sRGB display conversion. The 2× nearest-neighbor enlargement retains the original 320 × 180 sensor samples. The field and surface receiver were both captured from the current street on native AMD WebGPU with the same tree, 42 s pose, camera, field and full vehicle configuration. The 512² receiver replaces diffuse transport once and retains the filmed scene's temporal resolve. The front-light acceptance uses settled clear air to match the offline camera. Numbers are relative to the mean reference luminance in each registered wood region. [Numerical results, source, module, camera and phases](media/oak-current-reference/native-front.json) · [Paired per-pixel linear samples](media/oak-current-reference/native-front-bark.csv.gz)

| Region | Field mean bias | Field normalized absolute error | 512² mean bias | 512² normalized absolute error |
| --- | ---: | ---: | ---: | ---: |
| Whole | −22.90% | 31.91% | −0.66% | 14.22% |
| Upper | −20.98% | 29.08% | −1.84% | 13.16% |
| Lower | −25.34% | 35.52% | +0.84% | **15.57%** |

The lower-trunk mean recovered, but its error exceeded the preregistered 15% limit by 0.57 percentage points. Before temporal reconstruction, the centered opaque sample had 14.75% normalized absolute error. Averaging the opaque samples at all 64 native jitter phases using equal weights raised that to 15.36%. The final clear-air resolve reached 15.57%. The footprint itself therefore crosses the acceptance threshold. Its average uses the renderer's sampling sequence and a uniform filter. It does not reproduce exposure-weighted history, neighborhood clipping or the independent Cycles sample positions. No production receiver change follows from this one front-lit camera.

The first mixed-resolution binding attempted to use seventeen sampled textures in one fragment stage. The logical WebGPU device permits sixteen. That attempt produced no score. A revised array layout requires its own validated measurement.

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
