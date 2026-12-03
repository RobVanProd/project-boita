# Scanned skin specular response

The driver’s scanned face and neck used one specular intensity across the skin. The source JPEG stores its photographed mask in grayscale RGB. Three r181 reads the material’s specular intensity map from alpha, which a JPEG supplies as 1 everywhere. The corrected material copies grayscale into alpha at load time and keeps the original scalar of 0.46. It uses the same JPEG, UVs, BRDF and one GPU mask texture. Each of the 1,048,576 bound alpha values matched the decoded grayscale byte in both native views.

![Registered rear three-quarter view inside the car and frontal view through the windshield](media/skin-channel/skin-comparison.jpg)

The highlights on the neck are slightly less pronounced inside the cabin. Through the windshield the visual difference is smaller. The blue reflection over the face persists. [Native V5 before](media/skin-channel/control-V5-crop.png) · [V5 after](media/skin-channel/candidate-V5-crop.png) · [Native V7 before](media/skin-channel/control-V7-crop.png) · [V7 after](media/skin-channel/candidate-V7-crop.png)

| Registered measurement, scene-linear Y | V5 rear three-quarter head and neck | V7 frontal head and neck |
| --- | ---: | ---: |
| Visible scanned pixels | 70,373 | 16,841 |
| Mean environment specular return, before → after | 0.00554 → 0.00127 | 0.00490 → 0.00236 |
| Mean direct light, before → after | 0.01108 → 0.01089 | 0.01849 → 0.01824 |
| Mean diffuse indirect, before → after | 0.07678 → 0.07763 | 0.08799 → 0.08855 |
| Mean absolute change / mean current linear beauty, transparent surfaces present | 3.88% | 1.30% |
| Mean absolute change / mean current linear beauty after SSGI | 5.08% | 1.74% |

The camera, scanned mesh transforms, identified pixels, albedo, resolved shading normals and roughness reproduced exactly between builds. The change in the diffuse indirect term follows the energy split in the unchanged physical shading model. V5 includes substantial neck and ear coverage. The material mask for V7 identifies the underlying visible head, including any pixels seen through eyewear and the windshield in the beauty capture. Displayed crops include the actual glazing. Both cuts use the full local City fleet, frozen noon, simulation time 42 s, high profile and 1920 × 1080 on the native RDNA 3 adapter. [Channel measurements](media/skin-channel/summary.json)

## What the scan supports

* All three RGB channels agree at every source specular texel. Whole-atlas 10th, 50th and 90th percentiles are 25, 62 and 99 out of 255. On a frontal subset of 4,844 triangles the area-weighted mean effective specular intensity is 0.1803 with the correction. The source image supplies relative variation. Absolute skin response for this person has no radiometric calibration here.
* The supplied head includes photographed sRGB color, tangent-space normals and the grayscale specular mask. Its normal scale is 0.60 and base roughness is 0.61. The driver has separate authored vertex-color beard darkening, hair geometry and eyewear. No capture metadata isolates illumination baked into the color texture. De-lighting that texture would require a matched reference.
* The rendered head retains 16,202 triangles. After welding coincident positions at one micrometre precision, all 64 one-sided boundary edges lie at the cut neck, between −169 and −144 mm in local Y. The measured lateral ear region has no boundary. It has no measured thickness map, absorption or scattering coefficients. For a transmission experiment use the same isolated geometry, close the neck consistently in both renderers or retain only verified local entry/exit rays, and compare front- and back-lit ear patches at fixed exposure. The current specular repair alone supplies no validation for a tissue model. [Geometry and map census](media/skin-channel/cpu-source.json)

## Reproduction

The source baseline is `c5bfcd1f9917f8f69acf7d8a8f4b333860e1dbda`. The control and candidate ordinary modules have SHA-256 `de0ce2d0f40254252ceb710070d3940d0d3731ce55e20ae8398f7c89808b163a` and `7f24c274b89f8d16153d7f31885a916a9edd08053f2113a95963176e52564e83`. The production code corrects only the registered input. The geometry-only scalp survey and the offscreen RGBA byte-loader control also pass.

Apply the linked fixture patch to that base revision in a separate checkout with the pinned dependencies and private City bundle. Run `node bench/transport/build-skin-pair.mjs`. Serve `dist-skin-control` on loopback port 5685 and `dist` on 5686. Run `node bench/transport/capture-skin-channel.mjs`, then `python bench/transport/score-skin-channel.py bench/results/skin-channel/native`. Raw files are little-endian float32 rows; each corresponding receipt names and orders the columns. The numeric analysis used twelve matched screen-space phases per composed view. This study did not benchmark startup or infer frame cost from diagnostic readbacks. [Exact source and capture patch](media/skin-channel/fixture.patch)

| Pose | Before | Corrected |
| --- | --- | --- |
| V5 | [Receipt](media/skin-channel/control-V5.json.gz) · [Pixels](media/skin-channel/control-V5.f32.gz) | [Receipt](media/skin-channel/candidate-V5.json.gz) · [Pixels](media/skin-channel/candidate-V5.f32.gz) |
| V7 | [Receipt](media/skin-channel/control-V7.json.gz) · [Pixels](media/skin-channel/control-V7.f32.gz) | [Receipt](media/skin-channel/candidate-V7.json.gz) · [Pixels](media/skin-channel/candidate-V7.f32.gz) |
