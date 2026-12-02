# Backlit street oak receiver comparison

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

The `BIOTA_OAK_LIVE_SUN=1` diagnostic, when built into the study page, preserves the ordinary cascaded direct solar calculation while applying the candidate's sky and diffuse bounce. The harness rejects that option on a bundle lacking the corresponding material input. This is a separately registered test of whether static direct transport can be removed from the candidate.
