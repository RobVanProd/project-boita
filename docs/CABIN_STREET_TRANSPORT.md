# Light reaching the driver on two passes through the station

The ordinary overcast windshield at 42 seconds shows a broad pale reflection. At 101.5 seconds, the hero returns along the opposite lane and the frontal view contains a darker face with a localized bright reflection on the left. Both frames use the same sky, exposure and production glazing. The crops retain the original image scale. [Full registration](media/cabin-street/street-registration.json.gz)

![The side of the driver’s neck and the face through the windshield on both station passes at noon, under overcast light and at sunset.](media/cabin-street/cabin-street.jpg)

## Production measurements

Each entry gives the percentage of direct, indirect diffuse and reflected environmental luminance contributed by indirect diffuse, summed across the registered opaque skin samples. The images also include the windshield and post-processing. The table measures the underlying surface channel separately. [Per-region luminance](media/cabin-street/native-score.json) · [All 12 raw receiver readbacks and frame fingerprints](media/cabin-street/native-readbacks.zip)

| Camera and time | Noon | Overcast | Sunset |
| --- | ---: | ---: | ---: |
| V5 side, 42 s | 87.5% | 98.2% | 98.3% |
| V7 front, 42 s | 80.6% | 78.4% | 96.8% |
| V5 side, 101.5 s | 98.1% | 98.7% | 98.7% |
| V7 front, 101.5 s | 94.4% | 96.6% | 96.2% |

Clean production `ed73a172881c608efd596c00f3d323b45a15834b`, bundle `35883e95ecdeeff7a8d41550db0157b7892143935daa2ee2a6d615270a6f7bb7`, rendered each view on hardware WebGPU at 1920 × 1080, High, with 64 fixed-time settle frames. The fixture verifies both camera matrices, the scanned head and vehicle transforms, all ten private fleet actors, active pickup detail, seven fleet file hashes, sky, field, wind and exposure. Each view has 16 side or 20 frontal skin samples. The return time was selected from route geometry before measuring light. The two car positions differ by 0.31 m down the road and face opposite directions.

## Independent ray controls

The same posed triangles and dielectric-sheet law launch 1,024 paths per receiver. The exit record stores each ray’s world position, direction, RGB throughput and number of diffuse and glazing events. The former study's 32 angular bins discarded exit positions. Reconstructing its isolated noon direct sky from the new rays reproduced its mean within 0.15% in each view, with normalized absolute receiver errors of 2.25% side and 1.84% front. The extracted shared sampler also reproduced every recorded value in the previous 128-path JSON control. [Independent checks](media/cabin-street/exit-check.json) · [Original isolated study](CABIN_APERTURE.md)

At the return heading, rounding the projected anatomical point to a display pixel changed the measured normal by up to 10.76° in V5 and 3.68° in V7. The final tracer uses the measured native normal and the skin intersection of that pixel’s eye ray. Its largest positional shift was 0.863 mm. The final run retained 46,104 outgoing rays from 73,728 launched. The check records the residual RGB throughput of paths stopped at five diffuse interactions.

Intersecting only the explicitly opaque rigid meshes of the settlement and private fleet removed **5.79% and 7.23%** of the sampled upward direct-sky luminance at V5 and V7 at 42 seconds. On the opposing heading, those figures were **6.91% and 3.96%**. These controls include 48 rigid settlement meshes/instances and 284 rigid fleet meshes/instances. They exclude cutout foliage, ground returns, tree transmission, sunlight and bounced light from exterior surfaces. The existing archived street-donor export uses the older `e33af2d` field and V2 traffic selection. A renderer bias or calibrated change to skin lighting requires a current exterior radiance reference at these window rays.

## Reproduce

From the repository checkout with its pinned dependencies, set `$privateFleet` to the installed project's City Sample directory and `$production` to a loopback preview of the identified clean build. The second command uses the native GPU. The remaining commands run on CPU. The compact published receipt contains all twelve direct, indirect, reflection, normal, albedo and opaque beauty readbacks. The full PNGs and ray arrays stay in `bench/results`.

```powershell
node --import tsx bench/transport/cabin-aperture/street-register.mjs bench/results/cabin-recipe $privateFleet
node bench/transport/cabin-aperture/street-capture.mjs $production bench/results/cabin-recipe/street-registration.json bench/results/cabin-native ed73a172881c608efd596c00f3d323b45a15834b 35883e95ecdeeff7a8d41550db0157b7892143935daa2ee2a6d615270a6f7bb7
node --import tsx bench/transport/cabin-aperture/street-register.mjs bench/results/cabin-registered $privateFleet 1024 bench/results/cabin-native
python bench/transport/cabin-aperture/exit-check.py bench/results/cabin-registered
python bench/transport/cabin-aperture/street-score.py bench/results/cabin-registered/street-registration.json bench/results/cabin-native bench/results/cabin-registered/native-score.json
python bench/transport/cabin-aperture/street-sheet.py bench/results/cabin-registered/street-registration.json bench/results/cabin-native bench/results/cabin-registered/cabin-street.jpg
```
