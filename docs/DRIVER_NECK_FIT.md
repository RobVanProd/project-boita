# Photographed driver neck and collar

The side cabin view showed a triangular wedge under the driver's jaw. Ray casts through the matched images traced it to a procedural neck intersecting the photographed skin. The frontal view exposed the second surface across much of the area above the collar. The hero now uses the original photographed geometry down into the crewneck, with a local extension of up to 16 mm. The shirt retains its original shoulder and collar positions.

![Matching native side and windshield views before and after fitting the driver scan to the collar](media/driver-neck-fit/driver-neck-fit.jpg)

The source scan's upper 8,254 vertices retain identical positions, normals and UVs. The lower extension blends recomputed normals into the original scan. Other characters use the same decoded scan positions, normals, UVs and indices as before. The hero's grip, arm rig and steering pose carry forward from the accepted release. [Driver source](../src/world/driver-scan.ts) · [Steering-wheel fit](DRIVER_OVERHAND.md)

| Registered crop at native pixel coordinates | Rays that previously hit the procedural neck | Same rays that reach the scan after fitting |
| --- | ---: | ---: |
| V5 side, 42 s | 1,946 | 698 |
| V5 side, 101.5 s | 1,755 | 563 |
| V7 front, 42 s | 2,790 | 2,765 |
| V7 front, 101.5 s | 2,765 | 2,746 |

All four crops have zero newly empty rays. Rays previously hitting the outer wedge now reach the clothing or cabin surface behind the corrected silhouette. Six native pairs cover noon for both cameras and headings, plus overcast for the two frontal views. The output was 1920 × 1080 High WebGPU on the RX 7800 XT. They share camera matrices, gaze, published sky, wind and exposure. The compared runtime was built from `d66e08a` and the shipping runtime source in `70e10f1` has the same files under `src`, `public` and `assets`. [Exact camera and frame receipts](media/driver-neck-fit/driver-neck-fit.json)

The directional light arriving from the wooded street is a separate calibration. [Production cabin light measurements](CABIN_STREET_TRANSPORT.md)

The ordinary integrated cabin at `fe99c38` combines the collar fit, the overhand grip and the shared coupe texture. The installed ten-vehicle fleet rendered at internal and output 1920 x 1080 on the RX 7800 XT. The captured noon frame at time 42 shows the hands and corrected neck together. The dashboard and dark upholstery still need the separately calibrated street-light comparison. [Integrated native frame](media/driver-neck-fit/integrated-cabin.jpg) | [Build and frame receipt](media/driver-neck-fit/integrated-cabin.json)

## Reproduction

Run the CPU mask capture in checkouts of the baseline and fitted runtime. The capture recipes and native provenance follow the cabin daylight measurements. The native recorder accepts a comma-separated list of case names. Render the six labels in the receipt with the installed fleet, then pair the masks and native files with the scorer.

```powershell
node --import tsx bench/transport/cabin-aperture/neck-mask.mjs bench/results/neck-mask
python bench/transport/cabin-aperture/neck-score.py $previousNative $fittedNative $previousMask $fittedMask docs/media/driver-neck-fit
```


## Dashboard speed

The instrument texture displayed 0 km/h throughout the route. The coupe now reads its speed from the same route sample as its position and wheels. The existing gauge and instrument labels keep their original texels outside the speed window. The texture uploads on integer changes to the speed display. Seeking the route updates it immediately.

![Matched native dashboard crops with the original display and the new reading at two route speeds](media/driver-neck-fit/dashboard-speed.jpg)

The normal V5 cabin shows 26 km/h at 42 s, 10 km/h in the bend at 7 s and 26 km/h after seeking back. The render used High WebGPU at 1920 × 1080 and the installed City fleet. The original grip, cockpit geometry and gauge colour remain. The tested build `f54c17e` and production `6b0cf0c` share the same runtime source and tracked assets. This test measures the gauge and the seek. First-traversal pacing with the change remains to be measured. [Frame hashes and registered crops](media/driver-neck-fit/dashboard-speed.json) · [Native capture procedure](../bench/transport/cabin-aperture/speedometer-capture.mjs)
