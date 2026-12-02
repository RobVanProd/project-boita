# Oak lighting with matched surroundings

The same photographed oak and finite 18%-reflectance ground plane now determine both the WebGPU probe field and the Cycles reference. Backlit bark on the published specimen measures **38.0% darker** in WebGPU across the same 7,849 pixels. The earlier street-field experiment measured 46.9%. Correcting the surroundings explains 19% of that original luminance difference. Both the sky contribution and the returned diffuse light still fall short.

![Former field, isolated field, Cycles, and matched sky and bounce contributions](media/oak/matched-oak-light.jpg)

The first three columns have the production exposure. The four contribution columns use a common fivefold gain for inspection. The table gives scene-linear luminance before the display transform.

| Lighting | Bark pixels | Former WebGPU | Isolated WebGPU | Cycles | Isolated error | Applied sky / Cycles sky | Applied field bounce / Cycles bounce |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Backlit noon | 7,849 | 0.00889 | 0.01038 | 0.01674 | −38.0% | 0.00402 / 0.00685 | 0.00261 / 0.00551 |
| Front-lit noon | 7,435 | 0.04227 | 0.04539 | 0.04921 | −7.7% | 0.00913 / 0.01507 | 0.00380 / 0.00890 |
| Overcast | 7,825 | 0.01203 | 0.01366 | 0.01907 | −28.4% | 0.00600 / 0.01034 | 0.00165 / 0.00387 |

The former and isolated WebGPU runs have bit-identical albedo images under all three lights. Their native wood masks and projections match exactly. Reconstructing the camera matrix changes at most 1.2 × 10⁻¹⁶ in a rotation component. Applied sky reaches 58–61% of the reference diffuse sky return. Probe bounce reaches 43–47% of the reference diffuse bounce. The latter includes additional bounces beyond the one traced by the runtime field. The signed effect of screen-space lighting on mean bark luminance was −0.00072, −0.00134 and −0.00086 in the listed order. The composite column includes direct, specular and screen-space lighting alongside the diffuse components. [Full linear measurements](media/oak/matched-oak.csv)

## Individual leaves

Three viewpoints each isolate a different blade on the exterior crown. Each camera is 18.5 cm along the blade's outward-facing geometric normal. The selection uses position, azimuth, height and facing before any lighting measurement. The gold pixels are the shared interior used in the table. Neighboring leaves and the complete specimen remain in both lighting calculations.

![Three resolved blades, their measured interiors and native and offline colors](media/oak/resolved-oak-leaves.jpg)

| Blade | Shared pixels | WebGPU composite | Cycles composite | Difference |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1,287 | 0.31115 | 0.35022 | −11.2% |
| 2 | 4,830 | 0.05599 | 0.08997 | −37.8% |
| 3 | 1,825 | 0.18406 | 0.18911 | −2.7% |

Blade 2 remains appreciably darker even across thousands of resolved interior pixels. Filtered cutouts at crown distance cannot fully explain this example. The native thin-leaf shader and the Cycles translucent closure still approximate transmission differently. These three exterior blades give evidence for specific material and lighting conditions. A whole-crown error requires a larger, spatially representative sample.

## What was held fixed

This experiment uses the frozen, pre-scaffold specimen from the [published oak study](OAK_VALIDATION.md). Its world-space wood, leaf and ground triangles are identical in the bake and the offline renderer. At native capture time the study re-exported the live geometry and each texture and compared SHA-256 digests against the bake inputs. The two noon cameras share one field. The stronger overcast wind changes blade positions, so overcast has its own field. Each camera uses its registered 320 × 180 sensor. All input checks and camera matrices are public. [Resource signatures and camera registration](media/oak/matched-oak-inputs.json)

The isolated bake uses the shipping 1.25 m surface-area voxelizer, 64 rays per probe, 12 secondary sky directions and six directional lobes. Its ground ends at the actual boundaries of the 160 m square. Bark and blade pigments use vertex colors and sixteen folded-square UV samples per triangle (ten distinct locations). Alpha-cutout coverage is measured from the exported leaf atlas. The source geometry and the lighting approximation therefore have separate, traceable identities. In particular, the bake approximates subvoxel foliage and represents sky visibility with directional lobes. The renderer's screen-space and specular approximations remain active in the composite. The measured residual does not prescribe an ambient intensity multiplier for the street.

The native comparison samples the actual indirect diffuse material output twice. Setting the field's bounce energy to zero while holding sky visibility fixed isolates applied sky return. Subtracting that measurement from the full indirect diffuse image gives the field's applied bounce, including the receiver's diffuse response. The Cycles sky control sets solar irradiance to zero and reads the diffuse-direct pass times diffuse color. For bounce it reads the fully lit diffuse-indirect pass times diffuse color. The Cycles path tracer uses eight bounces and two independent seeds. The previously captured full bark renders use 48 samples per pixel; the new solar-off and individual-blade references use 64.

The blade mask requires agreement in both Cycles seeds on material ID and distance to the selected world-space triangles. The native material image must agree with a separate indexed-blade coverage control. Two pixels of erosion remove unstable filtering and silhouette borders. Each final mask contains more than 1,200 samples. The CSV also includes base color and paired-seed differences.

## Reproduce

Use the original oak study from revision `471faf2` for both the native preview and the frozen fixture directory. Its [capture instructions](https://github.com/RobVanProd/project-boita/blob/471faf2/docs/OAK_VALIDATION.md#reproduction) generate the geometry, reference frames and identical camera recipes. Keep that preview running. Run the following from the updated repository, substituting the path to the regenerated frozen fixtures. Python needs NumPy and Pillow. The reference runner accepts a Blender executable on PATH or an explicit `--blender` argument.

The old street-field control uses SHA-256 `a4f5a5b225b5b3cb72ffda8186b3be6b3f4a058c7a15489d7ed94d7ac1872514`. Serve `public/assets` from the same 471faf2 checkout as its study JS when regenerating the first column. The isolated-field runner checks and serves its own weather-specific field. The [released street oak study](RELEASED_OAK_LIGHT.md) uses the rebuilt wood and production spray atlas.

```powershell
$frozen = 'bench/results/transport/oak-validation'
$study = 'bench/results/transport/oak-context'
foreach ($light in 'back','overcast') {
  node --import tsx bench/transport/oak-field-bake.mjs "$frozen/$light" "$study/$light"
  if ($LASTEXITCODE) { throw "Oak field failed under $light" }
}
python bench/transport/oak-field-reference.py $frozen $study --threads 4
node bench/transport/oak-field-native.mjs http://127.0.0.1:4173/oak-study/ $frozen $study
python bench/transport/oak-field-score.py $frozen $study "$study/review"
```
