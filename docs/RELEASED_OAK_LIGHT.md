# Lighting of the released station oak

The tree in this study is the oak drawn by the ordinary street. Its 31,112 wood triangles carry the scanned bark colour, normal and roughness maps. Its 10,720 folded spray triangles use the photographed four-sprig atlas. The comparison includes the entire tree and a 160 m square of neutral ground. The noon views reverse the camera relative to the sun. The overcast view uses the backlit camera. All three hold time at 42 seconds and use the registered 40° vertical lens and 320 × 180 sensor.

![Released oak in WebGPU and Blender Cycles under backlit noon, front-lit noon and overcast](media/released-oak/released-oak-comparison.jpg)

## Production field

The CPU baker now collects file textures as the static scene requests them. It finishes decoding before measuring the materials. Colour and cutout measurements reject missing images or unreadable pixels. Untextured surfaces use their material colour. With the real file at its native resolution, the production estimator records a visible fraction of **0.16844** at the oak's alpha threshold of **0.28**. Visible-texel mean linear RGB is **0.10514, 0.11582, 0.01617**. These are atlas measurements before vertex tint and illumination.

A clean bake includes 1,897,979 geometry triangles. Two runs produced the same 3,850,005-byte field with SHA-256 `cc6e1081cbf5a05404f314e82ce9d448775a1e08cd2a631c409ea3bbf554da82`. The regression reads the released atlas independently and compares its measured coverage and colour with the material record. A separate run with the sprig atlas absent exited before writing any field and named the missing file. The [field provenance](../public/assets/lighting/provenance.json) records input file digests, sampling parameters, aggregate geometry and material fingerprints, and the two station meshes.

## Matched experiment

The WebGPU column uses a dedicated field for the isolated tree and ground. The baker and Cycles consume the same exported world-space triangles with the production wind displacement frozen. Both noon cameras share that field. Overcast has its own field because its wind differs. During capture the native scene is exported again and its mesh and texture hashes are checked against the offline inputs. The scanner exports bark colour, roughness and OpenGL tangent-space normals separately. The field uses the diffuse pigment and cutout. Surface shading uses the normal and roughness maps.

The production bake represents a cutout surface using a whole-map mean. The isolated comparison samples each triangle's actual UV coordinates at sixteen folded-square locations. Those samples yield **18.86%** mean coverage over the released sprays. This difference reflects the weighting of the authored UV layout and finite sampling. The matched controls fix scene inputs while retaining the runtime field's 1.25 m cells, six directional lobes and one diffuse hit. Cycles uses eight bounces, 64 samples per pixel and seeds 17 and 83. Both composite images use the same display transform and exposure. Numerical values come from the scene-linear buffers before that transform.

The sky measurement zeros the native field's bounce coefficient and reads the applied indirect diffuse pass. Subtracting that from the original diffuse pass gives applied native bounce. Cycles sky comes from a second render with the solar source disabled. Its diffuse-direct and fully lit diffuse-indirect passes are multiplied by the receiver's diffuse colour. The composite also contains direct light, specular response and the runtime screen-space term. The leaf transmission closures and subpixel cutout filters differ between the two renderers.

### Bark luminance

| Illumination | Shared pixels | WebGPU composite | Cycles composite | Difference | Sky, WebGPU / Cycles | Bounce, WebGPU / Cycles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Backlit noon | 8,447 | 0.01122 | 0.02073 | −45.9% | 0.00387 / 0.00698 | 0.00402 / 0.00816 |
| Front-lit noon | 9,352 | 0.03167 | 0.04539 | −30.2% | 0.01082 / 0.01646 | 0.00609 / 0.01198 |
| Overcast | 8,440 | 0.01664 | 0.02553 | −34.8% | 0.00621 / 0.01113 | 0.00301 / 0.00632 |

Each measurement uses pixels where removing native wood changes albedo and both Cycles seeds identify bark. Pixels bordering a reference material boundary are excluded. Mean bark albedo differs by less than 1.6% in all three views. The runtime delivers 55–66% of the reference diffuse sky return and 48–51% of its diffuse bounce. The sun-off sky discrepancy remains even when the direct sun is absent. The larger bounce budget in Cycles is one difference affecting its bounce result. Neither measurement identifies a single shader change that would correct all three conditions.

### Foliage appearance

The backlit and overcast images show noticeably denser, darker sprays in WebGPU. Removing the sprays from the native albedo pass changed 23,936 pixels in the backlit view. The Cycles material-ID pass selected 21,352 foliage pixels at the same camera. In front light those counts were 18,900 and 16,304. These two mask methods respond differently to subpixel edges.

All 1,048,576 exported alpha texels match the released PNG exactly. The UV transform is the identity and the browser reports `flipY=true`; the exporter transfers the same UVs to Blender. In a backlit Cycles control, reversing the atlas vertically lowered the intersection-over-union of the native and Cycles foliage masks from **0.869 to 0.729**. In a separate control, with the original orientation and pigment, averaging only alpha over 4 × 4 texels before thresholding raised the overlap to **0.926**. Cycles then identified 22,844 foliage pixels. Filtering accounts for a measurable part of the apparent canopy thickness. This fixed-footprint control approximates one level of minification; the runtime selects a footprint per fragment. [Alpha sampling control](media/released-oak/spray-coverage.json)

On the joint foliage mask with a one-pixel margin, the runtime composite is 76.3% below Cycles backlit, 64.8% below front-lit and 75.8% below overcast. The masks contain 11,832, 7,842 and 11,837 pixels respectively. They can include different individual blades or different proportions of bright background along the primary rays. This compares the appearance of the crown, including transmission and filtering. The [original resolved-blade experiment](OAK_MATCHED_LIGHT.md#individual-leaves) remains useful for separating those effects. The released tree measurements retain the authored brightness settings.

![Street field, isolated field, Cycles, paired sky contributions and paired bounce contributions](media/released-oak/matched-oak-light.jpg)

The component panels use fivefold gain for readability. Numerical results include both composite and diffuse terms, albedo and paired-seed variation. [Linear measurements](media/released-oak/matched-oak.csv) · [Camera, field, texture and Cycles receipts](media/released-oak/matched-oak-inputs.json)

The earlier dense pre-scaffold tree remains a separate control. Rerunning the scorer on its frozen inputs reproduced all six published CSV rows exactly. [Original study and pinned field](OAK_MATCHED_LIGHT.md)

## Reproduce

First rebuild the production field and run the atlas regression. Create an independent static preview containing the public assets and the study bundle. A directory junction can replace the asset copy on Windows. Use a spare port as needed.

```powershell
node --import tsx scripts/bake-irradiance.ts
node --import tsx --test tests/vegetation-alpha.test.ts tests/coastal-irradiance.test.ts
$work = 'bench/results/released-oak'
$site = "$work/site"
New-Item -ItemType Directory -Force $site | Out-Null
Get-ChildItem public -File | Copy-Item -Destination $site
New-Item -ItemType Junction -Path "$site/assets" -Target (Resolve-Path public/assets)
node bench/transport/oak-study-build.mjs . "$site/oak-released" /oak-released/
python -m http.server 5488 --bind 127.0.0.1 --directory $site
```

From another shell in the project, use a hardware WebGPU-capable Chrome and a Blender executable on PATH. Both Python runners also accept an explicit `--blender` path. The scorer requires NumPy and Pillow.

```powershell
$work = 'bench/results/released-oak'
$url = 'http://127.0.0.1:5488/oak-released/'
node bench/transport/oak-study-capture.mjs $url "$work/frozen" lighting
foreach ($light in 'back','overcast') {
  node --import tsx bench/transport/oak-field-bake.mjs "$work/frozen/$light" "$work/matched/$light"
}
python bench/transport/oak-study-reference.py "$work/frozen" --materials authored --samples 64 --threads 3
python bench/transport/oak-field-reference.py "$work/frozen" "$work/matched" --no-blade-cameras --samples 64 --threads 3
node bench/transport/oak-field-native.mjs $url "$work/frozen" "$work/matched"
python bench/transport/oak-field-score.py "$work/frozen" "$work/matched" "$work/review"
python bench/transport/oak-spray-coverage.py "$work/frozen" "$work/matched" "$work/review/spray-coverage.json" --threads 3
```
