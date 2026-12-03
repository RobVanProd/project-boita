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
