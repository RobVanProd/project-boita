# Outboard and T-top on the coastal launch

At noon the stern previously showed a rounded rubber block above a straight leg and ring. The replacement has a swept, clear-coated cowling with a compression seal, a mechanical over-centre latch, a tapered cut-through air intake, a tilt pivot, a narrower lower housing, a skeg and a three-blade cupped propeller. The 34.8 cm propeller sits below the anti-ventilation plate. The hull and cowling share one coated draw with separate linear vertex colours. A 115-hp outboard performance bulletin shows the relationships between the enamel, intake, shaft and propeller on a working boat of this size. BIOTA’s geometry and surface colours were authored for this project. [Outboard reference](https://yamahaoutboards.com/getmedia/4c1b01ed-536b-416c-9220-22a28b1387c0/pb_god_xperience%202086%20cxp_f115lb_9-11-25_pnt_2)

The canvas rises 9.8 cm across the beam and sags between four transverse bows. The folded perimeter and two double-cloth sleeves follow the panel geometry. The separate underside and turned hem sit above the continuous metal rails. The two interior bows join the four console uprights, and the side running lights keep their existing positions. The material is shared with the other marine upholstery. A canvas T-top and its supporting frame can be seen in the manufacturer's 20-foot center-console brochure. [Canvas frame reference](https://marketingmaterials.gradywhite.com/electronic-media/brochures/?wpdf_download_file=L3Zhci93d3cvdmhvc3RzL2dyYWR5d2hpdGUuY29tL21hcmtldGluZ21hdGVyaWFscy93cC1jb250ZW50L3VwbG9hZHMvZG9jdW1lbnRzL2Jyb2NodXJlcy8xOTgwcy8xOTg5LnBkZg%3D%3D#page=6)

## Reported view and production release

![The reported V4 frame and the clean production launch at identical native crop coordinates](media/launch-equipment/reported-current.jpg)

The left panel reproduces the original reported frame (PNG SHA-256 starts `617e0a5b`). The right panel comes from the public application at clean revision `d9afba1`, opened without the transport fixture. Both use the same seed, noon weather, simulation second 42, native High resolution and crop from (815, 495) to (1325, 815). The closed bow, far gunwale and motor well are visible alongside the finished outboard and canvas. The public application loaded the five City Sample road models, close detail for the pickup and the fleet manifest. The native diagnostics reported zero geometry, asset and rendering errors. [Build, input hashes and local configuration](media/launch-equipment/ordinary-release.json)

The same clean bundle repeated the three registered launch camera transforms, including the close stern. The default 510 � 320 crop differed from the matching fixture capture by 0.59 of an 8-bit channel code on average, with a maximum difference of 194. The registered engine crop differed from the selected isolated geometry build by 0.57 codes on average. All seven rigid batches and their triangle counts matched. The clean moving recording contains 357 H.264 frames across 5.967 seconds. The 360 browser samples cover 76.66� of hull rotation, with 16.7 ms median and 16.8 ms p95 animation intervals. [Clean engine comparison](media/launch-equipment/clean-engine.jpg) � [Clean 1080p turn](media/launch-equipment/clean-turn.mp4) � [Per-frame boat, camera and time](media/launch-equipment/clean-turn-timestamps.json)

## Native comparison

![Before and after at the original V4 camera](media/launch-equipment/V4-noon.jpg)

The two releases use the same original six-metre hull, weather, time, water shader, wake, light transform, driver and full vehicle library. At the default V4 camera the crop exactly reproduces the bounds of the earlier launch-shell report. The registered water-level and two stern views retain the full 1920 × 1080 frame per panel. [Registered water-level camera](media/launch-equipment/launch.jpg) · [Stern quarter](media/launch-equipment/stern-quarter.jpg) · [Engine quarter](media/launch-equipment/engine-quarter.jpg) · [Matched capture receipts](media/launch-equipment/summary.json)

The first overhaul produced a brighter rounded cowling, three bright intake dividers and a broad plain canvas. In the selected fit the curved shoulder seam and latch make the removable lid legible, and a pair of reinforced canvas sleeves reveal the spacing of the supporting bows. [Three versions at the registered cameras](media/launch-equipment/hardware-study.jpg)

A level camera follows the starboard quarter through six seconds of ordinary simulation, starting at simulation second 56. The camera and hull positions, heading, local timestamps and recording hashes accompany the video. Both stern captures swept through 76.66 degrees. The selected H.264 copy carries 358 native 1080p frames over 5.983 seconds. At V4 the previous and current browser callback intervals both measured 16.7 ms median and 33.3 ms p95 over six seconds. During the stern turn both measured 16.7 ms median and 16.8 ms p95. These intervals include the overhead of real-time VP9 capture. A paced tour with independent CPU and GPU timings is required for performance acceptance. [Native stern turn](media/launch-equipment/stern-turn.mp4) · [Recorded time, heading and positions](media/launch-equipment/timing.json)

## Geometry and water

The rigid launch retains seven material submissions, including its transparent windshield. The original hull and fittings totalled 6,192 triangles. The finished assembly contains 12,782. The additional triangles describe the cowling sections, intake returns, blade curvature, metal bows and both sides of the canopy. The fixed display and motion captures cover the engine head and canopy above the water. The immersed propeller is rigidly batched. Its shape, spacing and clearance from the plate are checked against the mesh. The existing water system supplies the moving propeller wash. [Native draw counts](media/launch-equipment/summary.json) · [Engine and canopy tests](../tests/launch-equipment.test.ts)

All 6,380 vertical survey rays hit the dry shell above the registered floor. Across all six weather presets the new measurements of hull clearance exactly reproduced the earlier six-metre launch check. The minimum measured clearance remained 22.95 cm under overcast light. The finite survey samples 1,334 floor positions per pose against the actual displaced water triangles. [Shell survey](media/launch-equipment/deck.json) · [Original and repeated freeboard measurements](media/coastal-candidate/launch-freeboard.json)

## Reproduce

Install the project’s full vehicle library privately and build the previous and current trees into separate static directories. Serve them on loopback. Use the JavaScript SHA-256 from each build and run the following in PowerShell.

```powershell
$env:BIOTA_ADDITIONAL_POSES = 'bench/transport/launch-equipment-poses.json'
node bench/transport/holdout-capture.mjs http://127.0.0.1:5597/original/ output/old ORIGINAL_JS_SHA still-V4-noon launch stern-quarter engine-quarter V4-noon stern-turn
node bench/transport/holdout-capture.mjs http://127.0.0.1:5597/sewn/ output/new UPDATED_JS_SHA still-V4-noon launch stern-quarter engine-quarter V4-noon stern-turn
python bench/transport/score-launch-equipment.py output/old output/new output/published
node --import tsx bench/transport/launch-coverage.ts . output/published/deck.json
node --import tsx bench/transport/launch-freeboard.ts output/published/freeboard.json
```


For the production check, use the clean release at its actual asset root. Capture the public V4 with the public controls, run the registered camera and turn sequence against that same bundle, and compare the two with the archived reported frame.

```powershell
node bench/transport/launch-ordinary.mjs http://127.0.0.1:5598/ output/public RELEASE_JS_SHA RELEASE_GIT_SHA
node bench/transport/holdout-capture.mjs http://127.0.0.1:5598/ output/integrated RELEASE_JS_SHA still-V4-noon launch stern-quarter engine-quarter V4-noon stern-turn
python bench/transport/score-launch-integration.py output/reported output/new output/integrated output/public output/published
```
