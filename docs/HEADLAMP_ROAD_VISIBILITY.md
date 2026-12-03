# Where the coupe blocks the following vehicle's light

The original plane test found 378 points hidden from both lenses. In the native night image, only **34 of 4,656 archived, visible road receivers** were hidden from one lens of the following vehicle, and none from both. The predicted full shadow falls above the sampled road window. The car's bright rear and the road shadow are different receivers. [Original night light study](NIGHT_HEADLAMP_PHOTOMETRY.md) · [Rear paint comparison](HERO_PAINT.md) · [Road measurements](media/hero-paint/road-visibility/road-result.json)

![The native road samples at left, and the potential road footprint behind the hero at right. The red area shows where neither lens can illuminate the road plane.](media/hero-paint/road-visibility/road-projection.jpg)

## Visible road measurements

World positions and normals come from the registered native WebGPU capture. Each accepted pixel had coverage above 0.99, a world up normal component above 0.65, and a position within 16 mm of the 2.676 m roadway and 4.225 m of its curved centerline. Thin traffic paint is included. Overlapping image coordinates count once. This selected 2,016 near-road and 2,640 corridor pixels. Rays from the actual physical lens centers were intersected with the original coupe's 44 opaque meshes, stopping 3 cm short of the measured receiver. The implementation reproduced all 1,225 earlier pairs of plane-ray decisions. [Registered source and geometry witnesses](media/hero-paint/road-visibility/registered-inputs.json.gz)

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

A targeted native check should capture rendered world position, normal and direct light with the follower on and off in x780–1090, y475–655. This box covers the predicted central patch and its boundaries. The receiver test should preserve the hero's forward splash and its separately measured rear-paint return. This CPU study did not change source power or add a real-time shadow pass.

## Reproduction

From the repository root, the following commands rebuild the original licensed hero geometry, intersect the registered receiver points against it, reproduce the measured result and regenerate the map. The inputs contain source transforms, native sample locations and their measured direct contributions. The compact numerical outputs have been regenerated from the public-format inputs and compared byte for byte.

```powershell
$run = 'bench/results/road-visibility'
node --import tsx bench/transport/paint-study/road-rays.mjs $run
python bench/transport/paint-study/road-score.py $run
python bench/transport/paint-study/road-dose.py $run
```
