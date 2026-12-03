# Directional sky at the driver’s windows

## Predeclared experiment

The native noon driver samples are too bright and the side-to-front contrast is too small. The full shell and exterior direct-sky paths already predict the side mean within 2.47% and retain a 12.35% positive frontal error. This experiment asks whether a much smaller representation preserves those full-path contours. It tests one term of the lighting equation before implementing a new shader. [Underlying measurements](CABIN_SKY_PATHS.md)

1. Use the bounding-box centres of the production windshield, both front door panes and the rear window in vehicle-local space. Independently sample the exterior upward hemisphere with 128 azimuth cells and 64 equal-solid-angle elevation cells at each pane. Retain opaque rigid hits, actual wind-deformed cutouts and the frozen, registered sky. The shell remains outside this exterior query. The independently traced shell at each skin point supplies the fraction and directions admitted through the windows.
2. Test one windshield-centre exterior sample and, separately, four-pane sampling using the closest pane to each actual exit point. Bin exterior radiance in **1, 16, 32, 64 or 128** equal-area angular sectors. Each proposed bin is estimated from independent exterior rays. Receiver rays remain the hidden target.
3. Use only the shell geometry at 42 seconds to build a matrix of receiver-to-direction weights. Test the full matrix and ranks 1, 2, 4 and 8. Factorization sees which directions pass through the cabin geometry. Neither the measured exterior lighting nor Cycles values enter that fit. Hold the matrices fixed for both evaluation cameras, the opposite 101.5-second passage and all three sky conditions.
4. Record signed mean bias, normalized absolute error, worst receiver error and negative predictions. Keep side and front separate. Compare both original noon contours directly to the matched Cycles receivers. Compare every other case to its full shell-and-exterior path contour. The other ten independent Cycles references remain outstanding.
5. Prefer the smallest candidate whose signed and absolute errors against the exact-path contours stay within 10% in **every** camera, weather and heading, with no negative energy. Keep the whole sweep if no candidate meets that provisional representation test. The native/Cycles daylight gap, photographic appearance, direct sun and diffuse bounce still require their own checks.

## Runtime test boundary

On a detached High-profile test build, a viable low-rank model would store a small set of geometric transfer coefficients at the head surface. The car would evaluate the shared exterior-direction basis once per lighting update. The surface shader would interpolate the geometric coefficients and dot them with the projected RGB illumination. A four-factor model would use one four-channel attribute and four RGB light coefficients. Neither the coarse exterior representation nor the SVD implies that the head’s full surface will fit four factors. A feature would also need a parameterization for fine normal detail and a measured bound on the loss from interpolation.

The existing 20-metre-offset static roadside reflection capture needs its own numerical comparison before reuse as a window light source. Current noon evidence instead supports testing exterior visibility local to the car. Precompute road-aligned static visibility by direction, then evaluate it with the current sky. Keep window transmission, direct sunlight, reflected directions, skin reflectance and the existing field-bounce contribution independently observable in the first native test. Interpolating between route samples under moving trees and traffic is a separate temporal acceptance check. Only warmed native frame timings and ordinary driver captures can establish the cost and visible result in High.

## Reproduce

Use the registered receiver paths, installed private fleet and checked noon exterior donor from the cabin studies. The first two commands create local data containing scene geometry derivatives. Only summaries and radiometric sample values belong in public evidence.

```powershell
node --import tsx bench/transport/cabin-aperture/street-register.mjs bench/results/cabin-panes $privateFleet 0 bench/results/cabin-native - pane-probes
python bench/transport/cabin-aperture/sky-transfer.py trace bench/results/cabin-registered bench/results/cabin-panes $donors $donorReceipt bench/results/cabin-pane-hits
python bench/transport/cabin-aperture/sky-transfer.py score bench/results/cabin-registered bench/results/cabin-panes bench/results/cabin-pane-hits docs/media/cabin-street bench/results/cabin-pane-score.json
```

## Measured result

The full 128-sector, four-pane representation kept eleven of the twelve cases within the predeclared 10% contour-error limit. Its return-heading side view at noon reached **12.34%**. Cutting it to four factors increased the worst case to **15.32%**. Every candidate missed at least one condition. This sweep uses the original shell with car glazing and no spectacle attenuation, both for the receiver weights and for the per-ray target. The separate eyewear control below preserves that baseline. [All 44 configurations, twelve case contours and errors](media/cabin-street/angular-sweep.json.gz)

| Exterior sampling and receiver weights | Largest normalized absolute error | Cases above 10%, out of 12 | Lowest prediction |
| --- | ---: | ---: | --- |
| One window, one hemispherical average | 122.70% | 12 | Positive |
| One window, 128 sectors, full weights | 12.98% | 2 | Positive |
| Four windows, 128 sectors, full weights | 12.34% | 1 | Positive |
| Four windows, 128 sectors, four factors | 15.32% | 2 | Positive |
| Four windows, 128 sectors, eight factors | 13.44% | 1 | Negative in one case |

All twelve recomputed full-path contours reproduce the published cutout fractions within 0.000001. A follow-up held the exterior samples and angular binning fixed and recomputed the local shell weights for the opposite pose’s measured skin normals. Return-noon side error grew from 12.34% to 17.10%, while frontal error moved from 4.51% to 3.98%. Substituting the opposite pose’s receiver weights alone does not explain the side failure.

## The missing spectacle shadow

The largest frontal residual in the earlier full-path comparison sits on the cheeks. The original helper excludes translucent materials, with a specific exception for the car windows. It consequently skipped the driver’s own `driver-tinted-lenses`. The path-traced street includes them. The independent control restores those exact 22 triangles at the registered head transform, with the release’s opacity of 0.77. It intersects both straight segments of every admitted direct ray and multiplies its contribution by 0.23 per lens crossing. The cabin, glass, receiver normals, sky, exterior blockers and exposure are held fixed.

![Measured effect of the driver’s glasses, with the ordinary V7 capture and five facial regions](media/cabin-street/eyewear.png)

| Noon at 42 s | Original direct-sky estimate | With spectacles | Cycles | Signed bias before → after | Normalized absolute error before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| V5 side | 0.07052 | 0.07050 | 0.06882 | +2.47% → +2.44% | 5.41% → 5.39% |
| V7 front | 0.12845 | 0.11425 | 0.11433 | +12.35% → −0.08% | 14.14% → 3.62% |

The lenses intersect 818 of 4,982 admitted frontal rays and one of 1,116 side rays. At pixel (930, 452) on the left cheek, the path estimate falls from 0.2538 to 0.1714. The two independent Cycles measurements there are 0.1528 and 0.1527. A residual remains at that pixel even though the frontal mean agrees closely. Direct sky is now within 5.4% normalized absolute error across each of the two registered noon contours. The other ten cases have paired CPU contours and await independent Cycles references. [All forty-two-second and opposite-heading samples, traced crossings and opaque-lens control](media/cabin-street/spectacle-contours.json.gz)

The ordinary cabin still uses the previously measured exterior lighting field. The evidence supports including the eyewear in a local transport model. It also identifies a prerequisite for a hardware trial. Compare continuous directions at each actual window exit against the same directions sampled at a single point on each pane. That comparison isolates spatial parallax from angular binning at the failing return-side view. Resolve that error on a new held street position before allocating a GPU shader trial. No interactive cost was measured for these offline candidates.

```powershell
python bench/transport/cabin-aperture/eyewear-check.py bench/results/cabin-registered $donors $donorReceipt bench/results/cabin-pane-hits docs/media/cabin-street bench/results/cabin-eyewear.json
python bench/transport/cabin-aperture/eyewear-figure.py bench/results/cabin-eyewear.json bench/results/cabin-native/V7-42-noon.png bench/results/cabin-eyewear.png
```
