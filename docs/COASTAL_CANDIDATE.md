# Coastal candidate

**Goal status â€” IN PROGRESS.** The final review uses the [owner's standing brief](BIOTA_STANDING_GOAL.md). The frozen starting release is `997733e16437999cc767c8f8f27647cb11315fe1`; its ordinary Windows preview runs production source `de902c0` with the locally installed City Sample fleet.

| Gate | Starting status | Evidence or outstanding measurement |
| --- | --- | --- |
| Ten reference categories and seven visual dimensions | FAIL | The wide bank, crown, cabin and shoreline still have visible shortcomings. All ten starting categories scored 2–3. Night motion exposed repeated outlines on the road. [Review and captures](COASTAL_REVIEW.md) |
| Current oak lighting and crown coverage | FAIL | Bark bias exceeds 10% under all three lights. Establish normalized absolute error, gray-patch floor, reference convergence and resolved-leaf comparisons. [Baseline](RELEASED_OAK_LIGHT.md) |
| Windshield optics | FAIL | The prototype recovers 85% centrally and 43% near the edges. Ordinary production uses static reflection. [Baseline](WINDSHIELD_NEAR_FIELD.md) |
| Production inputs and stable donor selection | PASS at baseline | Decoded assets, field fingerprints, actual car detail and batch-independent donors were checked. [Receipts](STATION_LIGHTING.md) |
| Build, tests and 48 views | PASS at baseline | Repeat on the complete candidate. [Native release](STREET_LIGHTING_RELEASE.md) |
| Interactive pacing | UNVERIFIED | The starting 60.08 s tour had 2,169 complete rolling windows. Its slowest window averaged 30.75 fps. Strict p95 was 33.4 ms. Three full runs on the integrated release remain due. [Starting tour calculation](media/coastal-candidate/starting-tour-windows.json) |
| Navigation-to-ready loading | UNVERIFIED | A validated first draw covers only part of navigation-to-ready time. Three cold/warm pairs and matched controls remain. |
| Independent final review | UNVERIFIED | Submit the integrated slice once the engineering and provisional visual gates pass. |

## Current work

1. Resolve the oak light and cutout discrepancies and the incorrect reflection of nearby objects on the real windshield. Keep all predeclared poses, rays and masks.
2. Review the visible street, service lot, bank and coast from the ten reference categories and independent holdouts. The released V5 cabin shows a jagged skin patch through the driver's dark hair. Test whether the authored hair shell intersects the actual head by checking both surfaces along common rays. Fit the hair to the scanned scalp if crossings reproduce. Reject a change that leaves holes, covers facial features or moves the camera.
3. Freeze the pacing method before new measurements. Use a 0.2 ms timestamp tolerance, conditional on recorded browser timer quantisation, with strict and tolerance-adjusted results both reported. Retain long frames, complete ten-second windows and every run. Loading times use navigation start and the first interactive-ready signal.
4. Use the independent visual review to rank the next ordinary-scene changes. Keep the released wet materials, correct windshield Fresnel, fleet, launch preparation and static-probe membership as regression controls.

### Land cover experiment

The workshop and bank holdouts show flat, open grass beyond the rooted strip, with isolated crowns and little transition from turf to the sandier bank. Test whether mapping the measured crown footprints and the exposed dune margin to separate photographic ground surfaces gives the broad bank visible soil and litter transitions while preserving the managed turf and worn paths. Use the existing CC0 2 m Leafy Grass scan and 15 m Aerial Grass Rock scan at their survey scales. Compare the same wet bank, overhead workshop, V1, and V2 views. Reject a conspicuous material boundary, tiled pattern, change in shoreline/wet-road controls, or missing shader inputs. Continue with rooted mid-distance plant groups where a surface change leaves visible blades disconnected from the ground.

The independent night drive also exposed repeated bright horizontal marks under the hero rear bumper in motion. Preserve that recording and reproduce the effect in matched motion before editing the night lighting.


### Driver scalp

In the ordinary passenger view, two skin-coloured patches broke through the driver's dark hair. The original hair was shaped around cross-sections of an approximate head. Each hair shell and lock now fits the first skin intersection on a horizontal ray through the actual released head. A local mask keeps the ear clear. The procedural head still uses its authored hairline.

The same 1,568 rays through the crown and lower back of the head found 109 crossings before and zero after, with 1.59 mm minimum clearance after fitting. An earlier ear-mask experiment still exposed a smaller patch in the native cabin even though its original 1,239 crown-only rays passed. The final ear mask and the extra lower probes cover that regression. The two native high noon frames use the same V5 camera, time and head scan. The starting frame settled for 12 callbacks and the new frame for 64. Ground and hand experiments in the latter build fall outside the crop. [Geometry receipt](media/coastal-candidate/driver-scalp.json)

![Before and after, same native cabin image region](media/coastal-candidate/driver-scalp.jpg)

Run the geometry survey against the installed scan with `node --import tsx bench/transport/driver-scalp.ts bench/results/scalp-clearance.json`. Vision and clearance checks apply to the visible scalp defect. The driver's wrist transition, arm shading and cabin lighting still need work.


### Bank and shallow water

The registered wet bank and service lot overlook show the oak dripline, sandy open ground and worn footpath at normal scene scale. A one-metre coverage field follows actual oak crown transforms. It places photographed leaf litter below the trees and a 15 m rock-and-grass survey across exposed ground. The linear diffuse bake reads the same two weights. In the experimental build 35,978 low runners follow that planting pattern. Their roots sit on the rendered terrain triangles. The wet bank still has broad gaps and visibly repeated tall grass. Root geometry, coverage and frame cost remain under review.

![Wet bank, with the same camera, rain and roadside trees](media/coastal-candidate/wet-bank.jpg)

![Workshop overlook with new ground surfaces](media/coastal-candidate/workshop-bank.jpg)

Under the boat, the former seabed mixed brightened sand with darkened lawn turf. A 15 m littoral rock survey and 2 m carbonate survey now supply registered colour, surface normals and roughness. These are terrestrial scans used to represent submerged material. The water column still controls light transmission. The revised wake follows the launch's emission history with variable lateral spread and foam decay. The native before/after shows a more finely divided seabed. Repeating bright wave crests in the wake and the shape of the boat's shadow remain visible. [Coast Sand Rocks 02](https://polyhaven.com/a/coast_sand_rocks_02) · [Coral Ground 02](https://polyhaven.com/a/coral_ground_02)

![Boat above the noon shoal](media/coastal-candidate/shoal-noon.jpg)

![Same fixed oblique shoal view in overcast light](media/coastal-candidate/shoal-overcast.jpg)

The comparison build used native high WebGPU, the installed fleet and the frozen camera recipe. The later land-light bake also incorporates average drowned-bed reflectance and water-column attenuation. It needs a repeat capture on the integrated build. The 6 s boat recording is a visual witness. Its encoded frame rate measures delivery of the clip. Use the full ordinary foreground tours for the interactive gate. [Native capture hashes](media/coastal-candidate/bank-and-shoal.json) · [Six-second native boat recording](media/coastal-candidate/working-launch.mp4) · [Lighting inputs](../public/assets/lighting/provenance.json)

The night temporal fix and its registered moving-road comparisons are on main. An independent review of the integrated night road and the lamp material correction remain open. [Moving-road experiment](NIGHT_ROAD_MOTION.md)
