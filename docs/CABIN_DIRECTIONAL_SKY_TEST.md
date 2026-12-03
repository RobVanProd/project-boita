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
