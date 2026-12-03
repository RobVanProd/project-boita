# Backlit street oak receiver comparison

## Converged backlit street result

The filtered receiver meets the registered backlit bark thresholds on the frozen e33af2d street. Its upper, lower and whole regions each come within 2.2% of mean reference luminance, and all three have normalized mean absolute error below 14.4%. The original probe field gives 41.9–49.0% error in the same regions. This result establishes a single stationary backlit test. Front light, overcast, moving solar shadows and delivery through the ordinary renderer remain open.

![Fixed native street, registered bark and two independent 4,096-sample references](media/oak-gate/street-native/backlit-filtered-4096.jpg)

| Backlit bark | Pixels | Reference seed disagreement | Field bias / NMAE | Original 512² bias / NMAE | Filtered 512² bias / NMAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Whole | 8,447 | 4.56% | −28.79% / 44.35% | +0.27% / 20.29% | −0.76% / 14.25% |
| Upper | 3,144 | 4.88% | −34.82% / 48.96% | −5.06% / 21.70% | −2.16% / 14.39% |
| Lower | 5,303 | 4.40% | −25.56% / 41.89% | +3.12% / 19.53% | −0.01% / 14.18% |

References use 4,096 samples per pixel for each of two independent seeds and eight bounces. Across the three regions the two reference means agree within 0.031%, with per-pixel disagreement below the registered 5% ceiling. The independently rendered 18% gray cards agree within 0.011%. Both renders retain every original registered wood pixel. The full-frame equivalence check verified all 43 EXR channels before adding a camera-only stop outside the wood and its guard. The upper photographs use the original full cameras at 1,024 samples per seed. The lower reference crop and numerical scores use the two 4,096-sample renders. Three-dimensional geometry and exposure are shared. [Filtered receiver rows](media/oak-gate/street-native/filtered-512-at-4096.csv) · [Field and original receiver rows](media/oak-gate/street-native/original-at-4096.csv) · [Independent reference receipts and image hashes](media/oak-gate/street-native/backlit-4096-seeds.json) · [Camera-stop calibration](media/oak-gate/street-native/aperture.json)

## Front-lit street and overcast registration

The later ed73a17 street has a separately converged front-lit target with the same wood, camera and lights. Its lower trunk receives less indirect light. [Current matched reference](OAK_CURRENT_STREET_REFERENCE.md)

![Front-lit noon, original field, two screen-light controls and full-street Cycles](media/oak-gate/street-native/front-filtered-1024.jpg)

The camera now looks at the opposite side of the same trunk. Front-lit mean bark luminance is 0.04095 in Cycles, compared with about 0.01389 in the backlit view. The filtered receiver recovers the front-lit mean. Its lower trunk still exceeds the spatial-error limit in the two-seed 1,024-spp comparison.

| Front-lit bark | Pixels | Reference seed disagreement | Field bias / NMAE | Filtered 512² bias / NMAE |
| --- | ---: | ---: | ---: | ---: |
| Whole | 9,352 | 5.05% | −24.26% / 34.40% | +0.07% / 14.79% |
| Upper | 5,068 | 4.77% | −21.56% / 32.24% | −0.19% / 14.10% |
| Lower | 4,284 | 5.38% | −27.56% / 37.04% | +0.38% / 15.64% |

All original pixels are visible wood in both paths. The two independent gray cards agree within 0.03%. The whole and lower reference regions exceed the registered 5% convergence limit. Keep the result provisional and retain the lower trunk in further measurements. The foliage remains visibly coarser and darker than the reference in this front-lit view. [Front-lit native rows](media/oak-gate/street-native/front-filtered-1024.csv) · [Full camera and gray reference receipts](media/oak-gate/street-native/front-1024-seeds.json)

The overcast street export uses the same ordinary seven fleet files, 753 subjects, 469 source geometries and 273 material records. Its wind is 0.9, compared with 0.5 at noon. Five built-environment transforms also change. Its baked environment and registered woodland deformation must follow the overcast camera's own scene. [Overcast source, field and fleet receipt](media/oak-gate/street-donors/overcast.json)

### Imported material images across weather

The two exact street exports reuse 166 surface and normal filenames. Twenty-four of their images differ across a total of 1,830,809 texels. A filename-only EXR cache could give a new overcast surface a previously converted noon image. The largest source differences in the linear RGB channels are 0.117, 0.112 and 0.066. The published noon comparisons used the noon-only cache.

The importer now keys each derived EXR by its source pixel SHA-256, dimensions and conversion convention, and finishes writing it before exposing it to another reader. A test intentionally imported noon and overcast into one cache. All four channels of all 332 readbacks matched the corresponding source, including the transformed coordinates of the normal maps; 142 unchanged images reused their original path. Every noon EXR remained byte-for-byte identical to its archived input. [Real-asset cache check](media/oak-gate/street-donors/shared-exr-cache.json)

```powershell
python bench/transport/oak-donor-cache-check.py "$oak/street-donors/noon" "$oak/street-donors/overcast" "$oak/street-reference-overcast" docs/media/oak-gate/street-donors/shared-exr-cache.json --archived-noon "$oak/street-atlas/back/donor-bakes"
```

## Initial full-frame comparison

![Original field, original receiver, filtered receiver and Cycles; native and enlarged](media/oak-gate/street-native/backlit-filtered-512.jpg)

The same noon camera sees the complete registered street and its original bark texture and normal map in all three WebGPU views. The fourth column shows an independent Cycles camera. The rectangle in the upper row identifies the exact pixels enlarged 2× below. The trees and ground outside the registered trunk and limbs also appear in the pictures, but the numerical assessment only covers the 8,447 bark pixels. The canopy in the runtime pictures still differs visibly from the reference.

Both receiver candidates store sky, diffuse bounce and direct solar transport on the **same 512-square UV chart**. The previous one evaluated 192 paths per texel directly at 512². The new one evaluated the same lighting at 2,048², then area-averaged 4 × 4 source texels into each 512² texel. The higher-resolution evaluation follows finer geometric changes and averages more path samples. This experiment changes both factors. The native output retains the same lighting texture size and ordinary photographic bark material. Filtering affects the incident lighting data on the tree before rendering.

| Matched clear-air WebGPU vs. Cycles | Whole bias / NMAE | Upper bias / NMAE | Lower bias / NMAE |
| --- | ---: | ---: | ---: |
| Spatial probe field | −28.8% / 44.5% | −34.8% / 49.1% | −25.6% / 42.0% |
| Original 512² receiver | +0.3% / 20.8% | −5.0% / 22.4% | +3.1% / 19.9% |
| 2,048² source reduced to 512² | −0.8% / 14.9% | −2.1% / 15.15% | −0.1% / 14.8% |

NMAE divides the mean absolute per-pixel luminance error by the mean reference luminance of that region. All 8,447 pixels remain visible wood. This first estimate uses two full 1,024-spp cameras with eight light bounces. Their upper-region difference is 9.45%, above the 5% reference limit. The filtered upper region also exceeds the 15% native limit. Neither this row nor a visual improvement qualifies the release for the lighting gate. [Full numeric results](media/oak-gate/street-native/filtered-512-at-1024.csv) · [Airlight controls](media/oak-gate/street-native/filtered-512-air.csv)

The two receiver readbacks use the same e33af2d WebGPU study bundle, ordinary fleet, world donor content, UVs, wood geometry, camera, exposure, initial temporal sample and all 64 screen-space indirect-light phases. The 2,733,465-byte filtered pack occupies 3 MiB of native RGB9E5 lighting textures plus the original UVs. These measurements concern the frozen noon street. Moving leaf shadows, other light directions and the current evolving production world require independent verification. [Chart and donor fingerprints](media/oak-gate/street-native/resolution-inputs.json) · [Full reference and release scope](OAK_TRANSPORT_GATE.md)

## Reproduce the native comparison

Start with the registered e33af2d street checks, field, original 512² camera capture and fixed high-resolution chart described in the transport report. Set `$url` to that frozen loopback study and `$blender` to Blender. Use the same origin and application code for each chart variant.

```powershell
$oak='bench/results/oak-gate'
$media='docs/media/oak-gate/street-native'
& $blender -b -t 4 --python-exit-code 1 -P bench/transport/cycles_reference.py -- "$oak/fixtures/back" --output "$oak/street-2048/back" --samples 192 --seed 17 --threads 4 --bounces 8 --cloud-spatial --cutout-aov --secondary-donors "$oak/street-donors/noon" --oak-street --oak-street-from "$oak/street-blend" --oak-chart-from "$oak/street-512/back" --oak-lightmap 2048
python bench/transport/oak-pack-lightmap.py "$oak/street-2048/back" "$oak/fixtures/back" "$oak/street-2048/pack-512" --mip-level 2
$env:BIOTA_OAK_STREET_FIELD='26424e7285e9ba982f52b2336cb6b45bcd52f529951528d848bf307142fdd9ef'
$env:BIOTA_OAK_ATLAS='1'
$env:BIOTA_OAK_CLEAR_MATCH='1'
$env:BIOTA_OAK_RECEIVER_ONLY='1'
$env:BIOTA_OAK_PHASE_REFERENCE="$oak/street-air-native/back/native.json"
$env:BIOTA_OAK_ATLAS_DIR="$oak/street-2048/pack-512"
$dest="$oak/street-scale-native/512"
New-Item -ItemType Directory -Force "$dest/back" | Out-Null
Copy-Item "$oak/street-air-native/back/field.bin.gz","$oak/street-air-native/back/field.json","$oak/street-air-native/back/leaves.json" "$dest/back/"
node bench/transport/oak-field-native.mjs $url "$oak/fixtures" $dest back
python bench/transport/oak-street-score.py "$oak/street-reference" $dest docs/media/oak-gate/registration "$media/filtered-512-at-1024.csv" --lights back --samples 1024 --atlas-size 512
python bench/transport/oak-street-receiver-sheet.py "$oak/street-air-native/back" "$dest/back" "$oak/street-reference/back" "$oak/fixtures/back/scene.json" docs/media/oak-gate/registration/back-bark.png "$media/backlit-filtered-512.jpg"
```

For the confidence table, render the same two seeds through the calibrated aperture. The gray camera automatically removes the stop. The score command verifies that the exported images, camera, geometry, and all original mask pixels match their receipts.

```powershell
foreach ($seed in 17,83) {
  & $blender -b -t 4 --python-exit-code 1 -P bench/transport/cycles_reference.py -- "$oak/fixtures/back" --output "$oak/street-reference" --samples 4096 --threads 4 --bounces 8 --cloud-spatial --cutout-aov --secondary-donors "$oak/street-donors/noon" --oak-street --oak-street-from "$oak/street-blend" --oak-street-views "$oak/fixtures/back" --oak-street-seeds $seed --oak-street-mask docs/media/oak-gate/registration/back-bark.png
}
python bench/transport/oak-street-score.py "$oak/street-reference" $dest docs/media/oak-gate/registration "$media/filtered-512-at-4096.csv" --lights back --samples 4096 --atlas-size 512 --aperture-proof "$media/aperture.json"
python bench/transport/oak-street-receiver-sheet.py "$oak/street-air-native/back" "$dest/back" "$oak/street-reference/back" "$oak/fixtures/back/scene.json" docs/media/oak-gate/registration/back-bark.png "$media/backlit-filtered-4096.jpg" --precision "$media/aperture.json"
```

The `BIOTA_OAK_LIVE_SUN=1` diagnostic, when built into the study page, preserves the ordinary cascaded direct solar calculation while applying the candidate's sky and diffuse bounce. The harness rejects that option on a bundle lacking the corresponding material input. This is a separately registered test of whether static direct transport can be removed from the candidate.
