# The shadow across the harbor sun glitter

The V3 dusk capture shows a long, straight dark edge extending from the bow toward the camera. At pixel (805, 902), the direct path from the displaced water surface to the sun crosses the painted hull. The same geometric boundary moves to the right at sunset as the sun changes direction.

![Dusk and sunset native crops, with the predicted direct-sun occlusion edge in cyan on the right](media/water-shadow/prediction.jpg)

| Fixed V3 measurement at 1920 × 1080 | Dusk | Sunset |
| --- | ---: | ---: |
| Photographed sun elevation | 4.13° | 4.66° |
| First shadowed pixel on row 902, sampled every two pixels | 794 | 840 |
| Height of highest opaque caster projected to mean sea level along the sun direction | 43.47 m | 38.29 m |
| Registered image rows | 251 | 250 |
| Offset of the observed light-to-dark edge from the predicted edge | 1 px inside | 0 px |
| Mean display luma 5–12 px outside / inside | 175.3 / 95.5 | 205.1 / 166.3 |

The check used the released V3 camera, the boat and skipper pose at 42 seconds, and all ten visible opaque shadow-casting meshes on the launch. It displaced the actual indexed ocean grid with the production geometric wave spectrum and each weather condition’s wind. It intersected the camera ray with those water triangles, then cast a second ray toward the center of the photographed sun. At dusk, pixel (805, 902) hit water at (123.232, −0.090, 145.407) m. The second ray met triangle 126 of the painted hull 11.61 m away, at (118.336, 0.747, 134.915) m. The length in the table projects the highest caster to a level sea plane. Local receivers followed the waves.

For image registration, each row was aligned to its predicted first occluded pixel. The reported edge is the largest mean drop between adjacent five-pixel boxes across that set of rows. These observations verify the position of direct-light occlusion. Penumbra width still requires a finite solar disc and a matched filtering reference. [Receiver points, hull triangles, sun vectors and image hashes](media/water-shadow/ray-check.json) · [Aligned brightness profiles](media/water-shadow/image-registration.json)

## Reproduction

Use the two registered 1920 × 1080 V3 captures and their diagnostics from the a19b48d matrix. The geometry and scoring steps run on the CPU. [Native camera matrix](../bench/transport/camera-matrix.mjs)

```powershell
$matrix = 'bench/results/standing-goal/combined-a19b48d/matrix-release/matrix'
$result = 'bench/results/water-shadow-a19'
node --import tsx bench/transport/water-shadow-rays.mjs $matrix $result
python bench/transport/score-water-shadow.py $matrix $result
```

## Finite solar disc on the current coast

The production `ed73a17` dusk and sunset cameras register to the same displaced water surface and current launch geometry. The CPU control casts rays from that surface through the real angular radius of the sun, 0.2665°, against each of the ten opaque launch casters. Each row is aligned to its first center-ray occlusion. Direct visibility is the fraction of the solar disc visible from that water pixel. [NASA solar diameter](https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html?level=1) · [Current camera and asset fingerprints](COASTAL_CURRENT_GALLERY.md)

| Width of the transition from 90% to 10% disc visibility | Dusk | Sunset |
| --- | ---: | ---: |
| Median across registered rows 755–799 | 3 px | 2 px |
| Median across all registered rows | 7 px | 6 px |
| Median across registered rows 965 and lower in the frame | 10 px | 13.5 px |

The 128-direction and independently rotated 512-direction samples differed by 0.006 in mean visibility across the partial-shadow pixels. The growing width is a geometry prediction. A registered light-visibility readback is needed to establish how closely the current cascade filter follows it. The beauty image also contains variation from changing wave normals, reflected sky and the underlying bed. [CPU geometry and visibility samples](media/water-shadow/finite-sun-current.json.gz)

```powershell
node --import tsx bench/transport/water-shadow-rays.mjs bench/results/coastal-ed73a17-gallery/matrix bench/results/water-solar-disc-current ed73a172881c608efd596c00f3d323b45a15834b --finite-sun
```

## Native filter comparison

The first finite-sun filter reused the production cascade maps. It searched the depths around the projected launch, estimated a blocker distance, and used that distance to set the radius of a 24-direction disc filter. Two native High WebGPU captures measured direct sun visibility on the same water triangles. The stock and experimental modes shared the camera, opaque geometry, wave phase and lighting.

| Condition | CPU disc width | Stock width | Trial width | Stock partial-shadow visibility error | Trial error |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dusk | 7 px | 5 px | 4 px | 0.178 | 0.198 |
| Sunset | 6 px | 5 px | 4 px | 0.315 | 0.335 |

The trial made the transition narrower and increased the visibility error in both views. The ordinary renderer retains its cascade filter. A separate offset fit places the average native edge about one pixel closer to the lit side than the CPU reference. The next filter experiment needs to align the sampled blocker position as well as the transition width. Near and distant rows remain distinct in the raw visibility profiles. [Native visibility scores and bundle fingerprint](media/water-shadow/solar-shadow-comparison.json) · [Private shader patch](../bench/transport/water-solar-study.patch)

![Matched dusk and sunset water views with the two native filters](media/water-shadow/solar-shadow-comparison.jpg)

Apply the study patch with `git apply --unidiff-zero` in a checkout of `f638432`, with the installed private fleet and the previously generated CPU ray results. Build and serve it on loopback, then use the capture and scorer. The response is read from the water material before display exposure and post-processing.

```powershell
node bench/transport/water-solar-native.mjs http://127.0.0.1:5207 bench/results/water-solar-native 2e7c6de93a06ce4747628e93519cf0a3bb97c63c239760888e7bb86767168777
python bench/transport/water-solar-score.py bench/results/water-solar-native bench/results/water-solar-disc-current bench/results/water-solar-score
```
