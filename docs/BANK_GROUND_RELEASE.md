# Rooted colonies across the coastal bank

The bank between the sidewalk and the strand now has low, spreading grass over irregular ground. The texture beneath the plants follows the actual colonies. From above, exposed soil and the worn path remain visible as the plants grow denser across the bank. The standing and elevated comparisons below use the same cameras, weather and exposure with the current forecourt and airlight changes.

![Registered wet standing and noon elevated views of the bank before and after the new ground cover](media/bank-ground-release/registered-combined.jpg)

| Sample | Original projected plant cover | Rooted colonies | Original ground relief RMS | Revised relief RMS |
| --- | ---: | ---: | ---: | ---: |
| Six standing-view squares | 2.66–18.48% | 8.82–20.89% | 0.20–1.87 mm | 6.43–15.53 mm |
| First aerial square | 1.58% | 15.56% | 0.97 mm | 9.49 mm |
| Second aerial square | 0.00% | 7.63% | 1.39 mm | 16.52 mm |
| Third aerial square | 0.25% | 9.30% | <0.01 mm | 10.38 mm |

Cover counts projected plant triangles before texture cutout. Relief measurements remove the local slope first. The 22,613 tested runner roots on the bed met the rendered ground to within 0.001 mm. The 174,939 tested interior edges all shared two triangles. Across 3,423 pavement, sidewalk, path and strand probes the largest shift was 0.013 mm. The planted zone still shows bare soil. Canopy structure and broader vegetation density remain under review. [Coverage and native view metrics](media/bank-ground-release/bank-bed-measurements.json) · [Ground contact](media/bank-ground-release/contact.json) · [Root fits](media/bank-ground-release/root-fit.json) · [Mesh seams](media/bank-ground-release/mesh-seams.json)

## Scene and lighting inputs

The original terrain faces are subdivided in the planted region and raised using low hummocks and sampled [CC0 soil displacement](https://polyhaven.com/a/brown_mud_leaves_01). Connected stems reuse the installed [grass scan](https://polyhaven.com/a/grass_medium_02). Their positions also select parts of the existing [Grass004 material](https://ambientcg.com/view?id=Grass004), including its color, normals and roughness. The terrain carries this weight as a vertex value, with no additional texture sampler. The masks and geometry are fixed in world space. [Isolated geometry and material comparisons](media/bank-ground-release/trial-comparison.jpg) · [Ground material field checks](media/bank-ground-release/photo-cover.json)

The offline irradiance bake samples the same terrain triangles and planted-material weights at sixteen positions per affected voxel. Individual blades enter at this scale as averaged ground reflectance. The bake recorded 1,315 altered voxel inputs, with 48,684 of 7,335,674 decoded field bytes changed. The other static geometry and material fingerprints match the previous bake. The paired 1080p views use the rebaked field, the production fleet and the RX 7800 XT with no reported rendering or loading errors. [Bake inputs and field delta](media/bank-ground-release/field-delta.json) · [Matched native receipts](media/bank-ground-release/combined-receipts.json) · [Source file hashes](media/bank-ground-release/source-manifest.json)

To rebuild the field, run `node --import tsx scripts/bake-irradiance.ts`. Capture `bank workshop` with `node bench/transport/holdout-capture.mjs BASE_URL RESULTS BUNDLE_SHA bank workshop` in separate production builds. The base comparison uses `c5bfcd1`. For the earlier trials use the [saved comparison receipts](media/bank-ground-release/trial-captures.json) and the [initial bank geometry study](BANK_GROUND_GEOMETRY.md).
