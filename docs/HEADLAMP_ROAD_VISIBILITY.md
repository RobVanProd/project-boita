# Where the coupe blocks the following vehicle's light

In the registered 1080p night chase, the coupe blocks both of the following vehicle’s physical headlamps from **2,832 sampled points on the visible road**. The renderer still lights those points with the following beam. Its median contribution is **6.67% of direct luminance** there. Most of the light on this part of the road comes from the coupe’s own forward lamps. [Native readback and crop](#native-readback-inside-the-projected-shadow) · [Original headlight study](NIGHT_HEADLAMP_PHOTOMETRY.md) · [Rear paint comparison](HERO_PAINT.md)

![The native road samples at left, and the potential road footprint behind the hero at right. The red area shows where neither lens can illuminate the road plane.](media/hero-paint/road-visibility/road-projection.jpg)

## First measurement in the lower road window

The first readback covered 4,656 visible road samples. The coupe blocked one following lens at 34 samples and both lenses at zero. World positions and normals came from the registered native WebGPU capture. Each accepted pixel had coverage above 0.99, a world up normal component above 0.65, and a position within 16 mm of the 2.676 m roadway and 4.225 m of its curved centerline. Thin traffic paint is included. Overlapping image coordinates count once. This selected 2,016 near-road and 2,640 corridor pixels. Rays from the actual physical lens centers were intersected with the original coupe's 44 opaque meshes, stopping 3 cm short of the measured receiver. The implementation reproduced all 1,225 earlier pairs of plane-ray decisions. [Registered source and geometry witnesses](media/hero-paint/road-visibility/registered-inputs.json.gz)

The 34 affected pixels span x800–825 and y585–645, at 27.6–31.6 m forward from the following light. Its vehicle-body material obstructs 21 rays, tire tread obstructs ten and tire sidewalls obstruct three. The paired native render with the following lamp disabled measures its actual contribution. A per-lens estimate then allocates that total using each emitter's measured position, authored angular field, inverse-square falloff and receiver normal. Treating the two slightly different directions as one BRDF response introduces uncertainty for the partly occluded samples.

| At the 34 partly occluded receivers | Median | 90th percentile |
| --- | ---: | ---: |
| All direct lighting in the native render, scene-linear luminance | 0.05610 | 0.29104 |
| Following vehicle's isolated direct contribution | 0.01037 | 0.04238 |
| Predicted illuminance from the blocked lens | 0.0714 lx | 0.0923 lx |
| Blocked lens share of the pair's incident illuminance | 31.64% | 32.33% |
| Estimated removable direct luminance | 0.00329 | 0.01307 |
| Estimated removable fraction of all direct light | 5.65% | 8.08% |

The highest estimated removal was 0.01380 scene-linear. Giving the two lenses equal weight yields mean removal of 0.01062, compared with 0.00667 using their separate angular fields. Across the 4,656 sampled receivers the estimate is 0.0403% of their summed native direct light. Sampling density and camera coverage prevent treating that number as an image-wide or road-area-weighted effect. [All registered receiver values](media/hero-paint/road-visibility/registered-road.csv.gz)

## Where the full shadow would fall

Of the 378 previously blocked plane points, all lie within the camera frustum. The coupe also hides 154 from the camera. The remaining 224 have a clear camera-to-plane line of sight past the coupe. A supplemental three-pixel grid on the actual road-width plane, 18–55 m ahead of the follower, gives 1,321 cells hidden from both lamps but visible past the coupe. They span x861–1038, y486–576. The archived native road-corridor buffer starts at y585. Additional street geometry and the rendered surface can further reduce the visible footprint.

On those 1,321 flat-plane cells, the hero's own headlights predict median illuminance of 2.129 lx and the follower's pair predicts 0.120 lx. The follower accounts for a median 5.67% of all modeled vehicle illuminance, with the central 80% of shares spanning 4.85–6.38%. Street practicals and obstruction by other traffic are unmeasured in this calculation. The visible road ahead of the coupe should still carry its own beams even where the follower is blocked. [Per-source plane estimate](media/hero-paint/road-visibility/projected-dose.json)

## Native readback inside the projected shadow

We repeated the frozen night chase at time 42 with the same camera, exposure and ten City Sample vehicle placements, sampling every second pixel from x780 to 1088 and y475 to 653. The direct-light and surface buffers came from native Chrome WebGPU on AMD RDNA 3 at 1920 × 1080, High. Relative to production source `c5bfcd1`, the diagnostic commit `966ff656` adds world position to the inspection buffers. The recorder matched the coupe and following vehicle by lamp position, target and original candela. Five renders kept the other street and vehicle lights active. Both sources were first enabled, then the follower alone was disabled, the coupe alone was disabled, both were disabled and both were restored. The camera and light transforms were fixed throughout, with 32 frames to settle each state. The first and restored direct-light buffers were byte-identical. [Inspector source diff](media/hero-paint/road-visibility/position-diagnostic.patch) · [Capture metadata and samples](media/hero-paint/road-visibility/native-readback.zip)

Of 13,950 target points, 6,515 passed the road height, coverage, normal and centerline tests. Rays from the two lens centers, each 0.88834 m from the following beam’s center, were tested against the coupe’s 44 opaque meshes. Both lenses were blocked at 2,832 sampled road points, one at 2,693, and neither at 990. The fully blocked points span x858–1036 and y475–577. Geometry decisions matched all 1,225 earlier paired road-plane checks. The foreground control supplied a further 2,016 visible road samples.

![Two registered night-road crops with both vehicles’ lamps on and with the follower disabled. Red marks visible road samples blocked from both following lenses. Amber marks samples blocked from one.](media/hero-paint/road-visibility/native-shadow-road.jpg)

| At the 2,832 road samples hidden from both following lenses | Median | 10th–90th percentile |
| --- | ---: | ---: |
| All direct lighting, scene-linear luminance | 0.11257 | 0.05370–0.14126 |
| Direct contribution from the following beam | 0.00712 | 0.00249–0.01068 |
| Direct contribution from the coupe’s own beam | 0.10221 | 0.03585–0.12899 |
| Following beam’s share of all direct light, computed per pixel | 6.67% | 5.35–7.92% |
| Display change when the whole following beam is disabled, weighted 8-bit sRGB code values | 6.71 | 4.57–8.64 |

The physically obstructed following beam accounts for **3.58% of summed direct light across the 6,515 target road samples**. The coupe’s rear-panel control retained a mean following-beam contribution of 2.54885 scene-linear. Across all 8,531 ground samples, the median absolute residual when summing the independently isolated direct-light sources was 0.00000504, with a maximum of 0.000453. [Quantiles, source identity and buffer hashes](media/hero-paint/road-visibility/native-shadow.json) · [Per-receiver values](media/hero-paint/road-visibility/native-shadow-road.csv.gz)

The geometry test includes the coupe’s opaque parts and a 3 cm tolerance at each end of a ray. Glass, other vehicles and street furniture could introduce further transmission or occlusion. The 2,693 one-lens cases require separate weighting of the two emitters before assigning a removable contribution. The display crop measures removal of the whole following beam, including its influence elsewhere in the scene. A localized renderer shadow has yet to be evaluated in motion. All percentages here describe the recorded road samples at this camera and time.

## Reproduction

From the repository root, the following commands rebuild the original licensed hero geometry, intersect the registered receiver points against it, reproduce the measured result and regenerate the map. The inputs contain source transforms, native sample locations and their measured direct contributions. The compact numerical outputs have been regenerated from the public-format inputs and compared byte for byte.

```powershell
$run = 'bench/results/road-visibility'
node --import tsx bench/transport/paint-study/road-rays.mjs $run
python bench/transport/paint-study/road-score.py $run
python bench/transport/paint-study/road-dose.py $run
```

To reproduce the padded native measurement from its saved buffers, install the repository’s Node dependencies plus Python NumPy and Pillow. The ray test uses the Car Concept geometry shipped with the project.

```powershell
$run = 'bench/results/native-road-readback'
Expand-Archive -LiteralPath 'docs/media/hero-paint/road-visibility/native-readback.zip' -DestinationPath "$run/capture"
python bench/transport/paint-study/road-native-select.py "$run/capture" $run
node --import tsx bench/transport/paint-study/road-rays.mjs "$run/score" "$run/native-input.json.gz"
python bench/transport/paint-study/road-native-score.py "$run/capture" "$run/score"
```

A new native capture requires a clean local build with the [inspection patch](media/hero-paint/road-visibility/position-diagnostic.patch) applied to production commit `c5bfcd1`, the installed City fleet, and the hardware and viewport checks in the recorder. Pass its origin, an output directory, the compiled module’s SHA-256 and the clean diagnostic source commit in this order. [Native recorder](../bench/transport/paint-study/road-capture.mjs)

```powershell
node bench/transport/paint-study/road-capture.mjs $origin "$run/capture" $moduleSha $commit docs/media/hero-paint/road-visibility/registered-inputs.json.gz
```
