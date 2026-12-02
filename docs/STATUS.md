# BIOTA status

For screenshots and measurements available directly on GitHub, open the [current street comparisons](STATION_OAK.md). Build and import instructions are in the [project README](../README.md) and [lab guide](../bench/transport/README.md). The development history below identifies local preview addresses and generated experiment files on the capture workstation. Run-specific files under `bench/results/` are local artifacts.

## Station oak and production fleet benchmark

[Current street results, comparison images and hardware timings](STATION_OAK.md)

## December station revision

The street now uses rooted ground cover along the ten-metre sidewalk section, a rougher wet response for exposed roadside soil, and corrected angular reflectance on the hero windshield. The current comparison guide includes native images, lighting controls and reproducible measurements. [Station acceptance](STATION_ACCEPTANCE.md)

## Previous ten-metre roadside study

The preceding release used `index-Cl5VNQDV.js`, SHA-256 `41575b11defe3dd9ddc381f1d86293c9ce755e0aa2c7f1dc65380209a50ecda7`. At close range the City Sample pickup uses its original high-detail paint and chrome panels. The roadside oak has attached fine branches, and scanned leaf litter follows the joint between the sidewalk and the verge. The ten-metre lab provides fixed camera, weather and diagnostic controls. [Live street](http://127.0.0.1:5185/?preset=V2&weather=noon) · [Roadside lab](http://127.0.0.1:5185/lab/) · [Pickup panel comparison](http://127.0.0.1:5354/street-pass/pickup-close.jpg)

All 48 native 1080p camera and weather combinations passed on AMD RDNA3. At 1080p High, the 60.1-second wet tour averaged 37.5 fps, with a 36.3 ms 95th-percentile interval. At the fixed 720p road camera, median summed GPU passes ranged from 7.73 to 8.32 ms. The street review includes ten original references and five paired motion recordings. Release evidence (`bench/results/ten-metre/street-release/FINAL.md`) · [Reference and motion gallery](http://127.0.0.1:5354/street-pass/)

The interactive laboratory offers four real vehicle choices under fixed cameras and weather, including the two Switchboard vehicles with their wet-road reflections. A separate scanned-leaf oak study addresses the large silver highlights visible on the original foliage. Measured source, cameras and material controls (`bench/results/transport/road-lab/FINAL.md`) · [Live scanned oak](http://127.0.0.1:5185/lab-oak-optics/?labView=canopy&oak=scans). Its matched physical study compares the original pickup and pre-connection canopy with two independent Cycles seeds per condition. Under noon lighting, including the surveyed street in secondary rays changes the live matte sphere's brightness discrepancy from −30.3% to −17.6%, and the chrome sphere's from −2.5% to +17.5%. The native image and both offline cameras have identical target positions. [Interactive lab](http://127.0.0.1:5185/lab/) · [Lab gallery](http://127.0.0.1:5354/lab/) · Surrounding-world calibration (`bench/results/transport/road-lab/chart-world/REPORT.md`)

The optional photographed oak now uses the same individual blades with a switch for skylight transmitted through them. Sixteen native 1080p captures cover the whole station and the canopy at noon, sunset, overcast and wet. The close oak's mean scene-linear luminance rose by 26% at noon and 102% under overcast skies. Absolute accuracy on this geometry still needs its own Cycles comparison. [Compare the eight pairs](http://127.0.0.1:5354/lab/#scanned-skylight) · [Open the specimen](http://127.0.0.1:5185/lab-oak-optics/?oak=scans-backlit&labView=canopy&weather=noon)

## Street lighting and vehicle optics

The preceding street used `index-BFqoJ7Yk.js` (SHA-256 `25278d6983368dffc3cfb1a07796d5093fe59ae345499a49c8152da848f8ddbb`). All 48 native camera/weather captures completed. The 1080p high-quality wet tour averaged 38.2 fps over 60 seconds on the RX 7800 XT. Measured canopy transmission on the pickup moved from 46.7% to 15.2%, versus 16.4% in Cycles. The windshield now resolves both air/glass interfaces, and dipped headlamps illuminate the road farther ahead. Full surroundings made the Cycles paint darker and exposed excess energy on real-time wheel rims. Street measurements (`bench/results/transport/road-light-update/FINAL.md`) · [Reference images](http://127.0.0.1:5354/street/) · Secondary-light comparison (`bench/results/transport/verge-study/noon-energy/SECONDARY-SURROUND.md`)

## Roadside shade, wear and motion

The preceding local build was `index-DBzz-CaG.js`, SHA-256 `332ed4f5e6d22a3b71cce34158e03931f9e5c68c0910b6147661e2b2a0bc1927`. Six mature verge oaks cast broken sun across the traffic and walk. The service-yard perimeter uses reclaimed asphalt, scanned gray aggregate, and sheltered pockets of coastal shell. The existing service approaches and wheel-stop positions determine where the materials appear. The matched noon views and directional-light measurements are in the roadside study (`bench/results/transport/verge-study/FINAL.md`).

The rim shader integrates the variation of geometric normals across each pixel. Across 16 moving-camera positions it reduced frame-difference error by 11–13% against two independent supersampled controls. The five imported Fab City Sample bodies still appear in six moving and four parked vehicles. Wheel-rim results (`bench/results/transport/wheel-optics/README.md`)

The latest 60 s native 1080p wet route delivered 2,286 frames on the RX 7800 XT, with a 50.0 ms 95th-percentile interval and a 66.7 ms longest frame. The separate same-art study isolates the vehicle-cache change that reduced the reproducible hitch at 33.5 s. Final drive (`bench/results/transport/verge-study/final-sustained/sustained-runtime.json`) · Controlled hitch diagnosis (`bench/results/transport/tour-hitch/REPORT.md`)

A 13-second fixed-step sunset recording contains 780 unique native 1080p frames. Across 13 recorded camera poses, sky registration had a maximum yaw error of 0.018 pixels at 960 × 540 after masking the actual foreground power lines. Sunset drive (`bench/results/transport/verge-study/continuous/road-turn-60fps.mp4`) · Sky registration (`bench/results/transport/verge-study/final-sky/analysis/REPORT.md`)

The corrected 20 m fixture preserves the oak twig alpha atlas. Against two independent 1,024-sample Cycles renders per weather, relative RGB error on geometry interiors was 34.56% at noon, 21.84% at sunset, 34.89% under overcast skies and 21.39% when wet. The rim filter improved three of the four cases. Wet rim error rose from 66.25% to 66.90%. Current physical measurements (`bench/results/transport/verge-study/final-scores/REPORT.md`) · Isolated rim comparison (`bench/results/transport/verge-study/corrected-rim-comparison.json`)

## Earlier road material and light transport

The road lighting comparison uses `index-DUPIPkDh.js`, SHA-256 `a336ff8cfa3f04bde19a2ce4f2434c6d77cb161173c4d32f4a4b27d5233b7c6e`. The road rendering study (`bench/results/transport/FINAL.md`) links the measurements, comparisons and public build. The existing roadside scene uses a directional sky-visibility and diffuse-bounce volume, roughness-filtered local reflections on vehicle paint and hardware, and scanned turf, soil, asphalt, concrete and timber. The photographed sky supplies the sun attenuation, horizon scattering and diffuse illumination. The diffuse field accounts for which directions in the sky actually supply light to each surface.

Wet asphalt reflects the actual moving and parked vehicle geometry. On the fixed wet-road fixture, the isolated change reduced reflected luminance beneath the pickup from 0.259 to 0.029 across 2,804 sampled pixels. The Cycles result was 0.023. The workshop front uses the dimensions of its siding lips to retain fine shadows between boards. In a matched noon control, this reduced the wall's scene-linear RGB error from 32.12% to 27.46%. Both studies use the same lens, world time, geometry and sky on either side of the comparison. The matched final study (`bench/results/transport/combined-scores/REPORT.md`) records the full-scene controls and the error that remains after 64 production frames. The archived build study (`bench/results/transport/final-scores/REPORT.md`) retains the earlier materials and their own Cycles targets.

Diagnostics exposes albedo, shaded world normals, roughness, direct light, indirect diffuse light, visibility and environmental reflections. A separate fixture extracts the same 20 m road section for both WebGPU and Blender Cycles. Raw surface radiance, final screen-space composition and reference sampling noise are recorded separately. See [the study procedure](../bench/transport/README.md) and [world-camera measurements](../bench/transport/WORLD_REVIEW.md).

With the same geometry and material inputs on both sides, the final 64-frame WebGPU result brought scene-linear relative RGB RMS error against Cycles from 26.47% to 24.27% at noon, 23.31% to 21.65% at sunset, 37.04% to 33.95% under overcast skies and 28.04% to 20.93% after rain. The wheel rims still read too dark. Open pavement outside the wet truck shadow increased from 16.41% to 17.19% error. The 48-camera and weather review (`bench/results/transport/performance-matrix/visual-review.md`) covers the production scene at 1920 × 1080. The ten-image comparison (`bench/results/reference-review/index.html`) pairs it with the supplied art references.

The preceding public build was `index-CM4Bc7jK.js`, SHA-256 `53f7ec10727931f385479b54dc8062e4fcf3f4bc891ed4da98c64a95f8fdfe12`. It groups opaque vehicle parts that can share one draw into each shadow map. The source materials and motion rigs remain the same. Across five full-world views, all 23 measured camera-depth and shadow buffers matched byte for byte. In the wet 1080p linear-light check, seven foliage pixels changed, and the entire vehicle and road reflection matched. The independent optical check (`bench/results/transport/vehicle-shadow-acceptance/REPORT.md`) includes the two independent control captures.

The 60-second wet 1080p comparison (`bench/results/transport/vehicle-shadow-proof/README.md`) on the RX 7800 XT improved from 2,078 to 2,252 delivered frames, or roughly 34.6 to 37.5 fps. The 95th-percentile frame interval stayed near 50 ms, above the 33.3 ms target. The longest interval increased from 100.3 to 116.7 ms at the same point about 33.5 s into the route. Each build had one uninstrumented traversal. On the lighting-comparison build, disabling wet traffic reflections for a matched tour brought the mean from 28.89 to 27.60 ms and left p95 at 50.0 ms. The two reflection-control traversals both recorded a roughly 100 ms frame near route time 33.5 s. The fixed-camera measurements (`bench/results/transport/performance-world-report/README.md`) record GPU execution under each weather at 1280 × 720.

The sky-motion replay (`bench/results/transport/performance-sky-exact/registration.json`) repeats the same 13 camera matrices and 42° lens. Across 2,721 jointly textured sky directions at 960 × 540, the inferred displacement was 0.00094 pixels while stationary and 0.0322 pixels during translation. The worst yaw error was 0.01690 pixels.

## Windows hardware and reference review

The D-drive checkout is based on main at `084d36b` and contains local changes. It runs on Windows using a Ryzen 7 5700 and Radeon RX 7800 XT. The ten owner-supplied 3840 × 2160 screenshots cover daylight driving and shoreline, shallow water, overhead ground treatment, two windshield portraits, the sunset road and night headlight reach. These images were used for local comparison. The development renders and measurements are in `bench/results/living-coast/`.

Seven residents use the sidewalk, service yard and marina. Their feet stay planted through the stance phase, a mechanic works on the outboard and two people talk on the pier. Passing traffic, shoreline gulls, the helmed launch, its wake and a moored sailboat follow continuous motion across camera changes. The hood camera looks through the windshield at a scanned driver. The optional sound mix follows the camera and includes stereo shoreline field audio.

The owner can open `bench/results/reference-review/index.html` locally to inspect all ten source images alongside native-resolution captures. The work pickup now shares the road with the oncoming cab-over. Forked and spreading oak crowns break up the repeated roadside silhouettes. A barrier island, planted shoreline and apartment buildings extend the harbor view. Hulls, piers and the waterfront reflect in the water, and light attenuates on both the incoming and outgoing path through the shallows. Visible gaps include traffic and character variety, clothing motion and the pale distant water under the harbor cloudbank. Formal visual acceptance remains open.

### Roadside traffic, ground cover and windshield portrait

Five Epic City Sample bodies are in the local browser build. Six vehicles drive the coastal loop and four are parked. The ochre pickup and river-blue wagon head toward the marina while the delivery step van approaches in the other lane. The step van keeps its original lettering and graphics on both sides. With the same 108 m roadside viewing interval and 115.54 s lap, the longest wait for a vehicle fell from 30.65 s to 3.15 s. Full-loop checks measured 0.928 m between passing bodies and 2.656 m between bodies moving in the same direction.

At pedestrian height the grass banks against the walk. Shorter blades, pennywort runners and patches of exposed soil meet the slab, and dry leaves collect in the gutter. Openings at the footpath and launch remain at grade. Two additional supported palms shade the pavement. Three Sabal crown shapes have separate drooping leaf tips, and the taller pinnate palms carry curved fronds.

The hero windshield reflects the road and sky according to the viewing angle. The driver wears a short-sleeve crewneck, follows bends with their gaze and shifts their grip around the wheel on tight turns. The hero coupe retains its central seat. A native recording of the turn and the daylight and sunset comparison are in `bench/results/living-coast/windshield-portrait/`.

The outer waterfront now draws only exposed balcony soffits and roof surfaces. On the same 640 × 384 coverage masks the buildings retained their silhouettes with 21% fewer submitted triangles. At a 0.10 m near plane the sampled depth ties dropped from four to zero. At the former 0.035 m cabin setting they dropped from 96 to one. Current near planes range from 0.075 m inside the cabin to 0.35 m overhead. Close settlement trims and structural edges can still coincide at individual distant pixels.

### Earlier building and City Sample traffic pass

The marina and workshop use adjoining siding, trim and window geometry. The township and harbor glazing occupy openings in the exterior walls. Across the two sampled inland and harbor views, 448 window-to-wall depth ties fell to zero. Some roof and trim edges can still share a depth value at long range. Four matched pedestrian-height walks and the depth comparison are in `bench/results/living-coast/building-walk/`.

The complete Epic City Sample Vehicles source pack was verified against its original manifest across all 1,405 files. The local browser fleet incorporates vehicles 01, 02, 03 and 04 from the pack. Three drive the coastal loop and four occupy the service yard. Each car keeps its authored wheel radius, axle positions, glass and material layout. The full pack and browser derivatives remain outside git. The opening and windshield shots also feature the separate licensed hero coupe. The moving Fab vehicles have individually fitted drivers and local registrations. The four model files total 40.36 MB and contain 41,409 to 47,061 triangles each. Over a complete 115.54 s lap sampled at 120 Hz, the smallest conservative vehicle-to-vehicle clearance was 0.928 m. Tire bottoms sit within 2.7 mm of the model contact plane; the pickup clears its parking stripe by 0.107 m.

The fleet build `index-BaY6NCD9.js` (SHA-256 `1a726b1b5e030dae0b55e8fb76ec9d10afe69633d1bc7ae14cb0424379295dbc`) passed all 77 Node tests and the Python UV packing test. With the fleet, drivers, and rebuilt buildings enabled, its first live 1920 × 1080 tour averaged 46.42 fps. It recorded 2,792 frame intervals over 60.15 s, with 33.4 ms at p95 and 50.1 ms at maximum. There were no intervals above 100 ms. All 48 camera and weather combinations rendered with four identified Epic families, seven placements and three traffic drivers. The four model responses and seven placements were also verified in the separate recorded roadside run. A native Dawn/D3D12 render loaded and drew the same models with no shader errors. The saved full-tour video has no presentation interval over 100 ms. The raw video and telemetry are in `bench/results/living-coast/city-vehicles-final/`.

### Sky and camera motion

The photographed clouds keep their world bearing as the camera moves. Noon roadside WebGPU captures at 960 × 540 tracked 3,009 textured sky samples shared by both builds. With a fixed camera over 60 simulated seconds the measured displacement fell from 3.42 pixels to 0.002 pixels. At ten moving camera bearings the worst residual from the projected sky direction fell from 0.749 to 0.029 pixels. Results are in `bench/results/living-coast/sky-bearing-check.json`. The 60-second tour preserves its six authored positions and sight lines. The fastest turn now reaches 19.9°/s, down from 78.7°/s. Camera height stays between its surveyed elevations throughout each segment. At 100 samples per second the lowest clearance over the harbor pier boards was 2.74 m.

The sky-and-camera review used `index-DgvyfYcN.js` (SHA-256 `1734c2a2372c1ef76f85f80088f3389f790b9d8b1e9bbd522a29886cefb4d037`). All 73 automated tests passed. All 48 combinations of camera and weather rendered at 1920 × 1080. The first interactive tour retained 3,100 samples across 60.13 s and averaged 51.55 fps on the Radeon RX 7800 XT. Frame intervals were 33.4 ms at p95 and 33.5 ms at maximum. The separate live stereo recording had a longest video presentation interval of 93 ms. The fixed-step harbor excerpt contains 780 distinct frames at 60 fps. Timing and recording data are in `bench/results/living-coast/coast-stable/`.

### Preceding Windows build

The Windows production bundle was `index-C4j8gkmO.js` (SHA-256 `fc1bb2b933b9af8722364497928c70168563ac94641ecf8bcfb154aff09ab3c7`). All 66 automated tests passed. All eight camera modes rendered in all six weather presets in Chrome 158 at native 1920 × 1080 on hardware WebGPU. All 48 captures had clean browser, asset and geometry diagnostics. The functional matrix is in `bench/results/living-coast/verified-world-matrix/`.

A separate unrecorded, full-quality V6 sunset tour retained 2,821 frames over 60.118 seconds. It averaged **46.92 FPS**, with frame intervals of 16.7 ms at p50, 33.4 ms at p95 and 33.6 ms at p99. There were 6 frame intervals above 100 ms, with a maximum of 166.6 ms. This local development run missed the p95 target by 0.1 ms. Raw frame intervals and stalls are in `bench/results/living-coast/verified-world/V6-timing.json`. The project's prescribed repeated clean-build runs and independent visual review remain open.

A native Dawn/D3D12 smoke rendered the integrated roadside scene. A separate GPU probe measured the signed motion of an animated pedestrian and zero residual motion after freezing. In desktop Chrome touch emulation at 393 × 852, camera and weather switching, sound playback, and page width passed. Measurement on a physical phone remains open.

## Earlier published recovery baseline

**Reference parity has not been achieved. The current scene remains below the supplied images. Hardware performance is BLOCKED in the available execution environment. Formal visual and motion acceptance remain UNVERIFIED.**

The cloud browser provides neither a usable WebGPU adapter nor a WebGL 2 context. The connected-browser tool reports that an originating browser context is unavailable. These are observed access limits, not frame-rate measurements. The owner’s Linux machine reserved for another rendering project was not used.

The actual Three.js/TSL scene renders through native Dawn and SwiftShader, including the full-quality cascaded shadows, screen-space indirect light and temporal AA. These outputs are explicitly **SOFTWARE_DIAGNOSTIC**. They establish shader execution and support image review; they do not establish interactive browser speed, target-hardware correctness or reference parity.

### Systems in the earlier baseline

- Pinned dependencies, repeatable TypeScript/Vite build, explicit adapter/device ownership, actual-backend verification and fail-closed hardware classification.
- Six reference-category views, a continuous review route, free camera, weather/wind/exposure controls, image capture and evidence export.
- A 330 m connected road with 3.45 m lanes, a service lot with grounded curved entrances, original buildings, docks, shore access, utility wires and small props.
- A licensed detailed hero coupe with an actual cabin, wheel/steering motion and continuous chase/cabin camera rigs. Supporting vehicles follow the same paved loop without camera-dependent respawning.
- Photographic CC0 ground/asphalt maps with checksums, physically scaled material blends and aligned normal-map tangent axes.
- Original palms, oaks, shrubs and ground cover, plus four CC0 scanned coastal trees. Rooted wind and instance-correct prior deformation positions support temporal reprojection. Wind currently uses each plant prototype's local coordinates; a common spatial field remains unimplemented. The 122,000 grass clumps use spatial instance cells.
- Coverage-adjusted leaf mipmaps and documented residual coverage error. The licensed tree uses a static 95,000-triangle reduction; this is not a runtime LOD system.
- Sixteen geometric water waves and sixteen normal-scale components, depth-validated refraction, channel-dependent absorption/scattering, a continuous submerged sandbank, wave-following boat and aging world-space wake.
- Calibrated analytic sky, sparse projected clouds, three sun-shadow cascades, distance haze, sky reflections, screen GI and temporal resolve. Fixed-time capture sets cloud time before building the reflection environment.
- Gradual wetting/drying when changing weather interactively. Benchmark API and startup presets use immediate wetness snapshots for repeatability.
- Required glTF textures must contain decoded pixels before either imported model can become ready. Missing images fail visibly rather than silently removing material detail.
- Raw timing evidence, complete stall retention, clean-build provenance checks, native source hashes before/after capture, and rejection of software/unknown-adapter performance claims.
- Scene manifests with authored bounds, transforms, instances and material records. Missing LOD/collision/probe fields remain explicitly unsupported.

### Earlier development evidence

The 55-check automated suite and production build pass. Tests cover actual imported bytes and physical dimensions, required-texture failure, continuous route geometry, cabin clearance, forecourt grading, grass exclusion, wave derivatives, alpha coverage, geometry corruption and timing/build-provenance rejection. Recovery tests also cover CSM camera ownership, temporal jitter, renderer depth conventions before first render, parented-camera/lens updates, sparse frame readback and a default-off palm-fold experiment. Mobile tests cover explicit quality overrides, profile budgets, bounded diagnostic export and startup rejection of asynchronous GPU failures, including errors consumed by Three's own scopes.

The owner's phone screenshot shows a partial black scene at approximately 18 FPS. The [mobile repair](MOBILE_REPAIR_2026-12-01.md) adds a visible compact-touch rendering profile, touch controls and reliable GPU error reporting. Its exact device-specific failure is not reproduced in the available software renderer; successful desktop/native captures do not certify the phone. Unknown adapter metadata remains allowed for viewing and ineligible for hardware claims.

The interrupted shadow-camera work has been reconstructed. A native signed-velocity probe then found a separate instance-coordinate error: stationary transformed plants reported false motion as large as 0.193237 NDC. The corrected helper gives zero stationary velocity and preserves independently calculated mesh/local-deformation motion, including negative motion and the large-instance path. All seven probe cases pass from clean published source. Separate production water/foam graph probes pass as well. These are small native GPU checks, not full moving-scene acceptance.

[The recovery record](RECOVERY_2026-12-01.md) contains the completed controlled 1080p comparison. At matched 16- and 65-frame history, the corrected scene retains palm fronds, broadleaf clusters and grass that were heavily perforated by background history in the CSM-only capture. The CSM-only defect remains after 65 frames; extra settling alone does not solve it. The corrected run completed from clean published source with unchanged hashes and no shader, geometry or asset errors. The baseline's original dirty flag is retained alongside an independently passing tracked-source audit. The [committed evidence](../public/evidence/recovery/report.json) and `/review.html` page expose the images and settings. Adjacent late frames still vary on fine foliage; no convergence claim follows from the 65-frame count. Browser still capture defaults to 64 frozen settling frames, with the count recorded explicitly.

Native diagnostic renders have exercised the road, overhead, pedestrian, coastal, shallow-water and cabin categories during development. The integrated road comparison reached native 1920 × 1080 with sixteen fixed-time frames. The inspection path also rendered the new water depth/refraction logic under 4× MSAA without reported validation errors. These are individual software runs, not the complete hardware weather matrix.

Image review produced concrete corrections: the actual detailed coupe/cabin, fuller plant geometry, dense physically narrow grass, leaf mip coverage, graded access and forecourt junctions, continuous boat framing, a visible sandbank, irregular water components, and removal of cyan/black refraction artifacts. The near-car framing now permits a clearer material and contact review.

The volumetric-cloud experiment was rejected. Its first version terminated externally before readback; the texture-based version ran but showed obvious horizontal bands in both the road and coastal images. The runtime restores the cleaner projected-cloud baseline. [Experimental source and findings](experiments/README.md) remain available so a successful compile cannot be mistaken for a successful visual result.

Development captures live under ignored `bench/results/`; their diagnostics distinguish dirty source, changed files and exact settings. A release evidence bundle must identify the exact clean source commit separately from any later documentation commit. Selected images cannot establish motion stability or real-time performance.

## Open gates at the published recovery baseline

| Gate | State and remaining work |
| --- | --- |
| Reference image quality | Below target. The large temporal foliage holes are substantially reduced in matched 16- and 65-frame diagnostics. Fine palm edges, coarse/repeated crowns, abrupt grass distribution, building detail and local lighting still need work. |
| V0–V5 weather matrix | Individual software views exist. The complete hardware matrix and independent visual scoring remain required. |
| V6 and temporal stability | Continuous route and prior-position paths exist. Full-length camera, wind, shadow, wake and disocclusion inspection is not accepted. |
| Phone rendering | Compact touch profile and responsive controls implemented. The owner's partial-black failure still requires a same-device recheck; no phone FPS improvement is claimed. |
| Native 1080p, p95 ≤33.3 ms / p99 ≤50 ms | BLOCKED until identified hardware WebGPU runs. There is no measured target-hardware FPS claim. |
| Indirect light and reflections | Sky PMREM plus screen GI. No calibrated spatial probe field, arbitrary offscreen object reflection or matched same-scene path-traced reference. |
| Atmosphere | Analytic sky, projected clouds and distance fog. Volumetric clouds failed the visual experiment; moving-cloud shadows and continuous reflection refresh are absent. |
| Vegetation LOD / impostors | Not implemented. Current detailed meshes and grass cells do not satisfy projected-error or directional-impostor gates. |
| Water optics | Depth and surface geometry agree, and visible refraction failures were corrected. Seabed detail, foam breakup, offscreen refraction and full-motion stability still need review. |
| Scene contract | Authored bounds/material/instance export exists. Complete object provenance linkage, collision proxies, stitched terrain transitions and LOD error data remain incomplete. |
| Comparable or better than the reference | Not achieved. Formal acceptance needs the prescribed visual, motion and hardware evidence; no selected still or successful build closes it. |

Keep the slice compact. Continue from measured visual failures, and keep software diagnostics separate from hardware acceptance.
