# Coastal candidate

**Goal status — IN PROGRESS.** The final review uses the [owner's standing brief](BIOTA_STANDING_GOAL.md). The frozen starting release is `997733e16437999cc767c8f8f27647cb11315fe1`; its ordinary Windows preview runs production source `de902c0` with the locally installed City Sample fleet.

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

## Current gate results

The visually reviewed build at `a19b48d` adds the scanned shoreline and its rebaked lighting, the seated launch operator, the corrected headlamp pattern at the grille, and sky and local bounce on reflected traffic. The same near-windshield pass shades only the closest visible donor. Source `a705d6f` adds a settled shadow draw before High-profile WebGPU becomes interactive. The ordinary harbor opening and V7 cabin loaded at native 1080p with the installed fleet. These targeted checks leave the whole-scene visual gate open. [Shoreline comparisons](SHORE_CONTACT.md) | [Launch operator](LAUNCH_OPERATOR.md) | [Windshield lighting and cost](WINDSHIELD_DIFFUSE.md) | [Night-road evidence](NIGHT_HEADLAMP_PHOTOMETRY.md) | [Live build receipt](media/tidal-stones/preview.json)

The [GTA VI rendering study](RENDERING_STUDY.md) examines reflected-vehicle lighting, night-road photometry and shallow water at the surveyed beach.
 The [standing and aerial bank study](BANK_GROUND_GEOMETRY.md) found 0.00% to 1.58% low-plant triangle coverage in three elevated sample squares. Connected stems and shared grass crowns made little difference to the broad bank. The next ground experiment targets the measured gaps with locally varying low growth and real relief, using the same standing and elevated cameras.

Source `c5bfcd1` corrected the downward airlight and wet aggregate response. On the matched wet captures the aerial pavement recovered contrast while the distant harbor retained its haze. Nine native views matched the production fleet and cameras. [Forecourt evidence](FORECOURT_AIRLIGHT.md)

Source `92bf3fc` adds rooted grass colonies on raised ground and bakes the corresponding material weights into the static field. The matched street and workshop cameras show a greener, irregular bank with exposed soil and the worn path still visible. [Ground cover, contact and field measurements](BANK_GROUND_RELEASE.md)

The grip acceptance capture uses source `c878276`. It combines the new bank field and forecourt with the corrected scanned-skin mask and the reset upper-rim driver grip. [Skin measurements](DRIVER_SKIN_SPECULAR.md) | [Grip comparison and contact sweep](DRIVER_OVERHAND.md) | [Local build receipt](media/driver-overhand/reset-preview.json)

Source `39ae2eb` corrects rainwater retention on the vertical curb. The upper face regains scanned roughness while the cap and road retain their matched wet response. The same street capture exposed an abrupt reflection boundary below the gold pickup. [Native curb comparisons](WET_SURFACES.md#drainage-on-the-poured-curb)

Source `ed73a17` corrects that reflection boundary. The measured linear luminance step fell by 88.2% at the station and 85.5% from the offset camera in the clean High WebGPU build. The corrected rain response and the accepted upper-rim grip are in this build. [Wet pickup comparison](WET_TRAFFIC_REFLECTION_EDGES.md) · [Current 48-view gallery](COASTAL_CURRENT_GALLERY.md) · [Workstation preview](http://127.0.0.1:5205/?preset=V2&weather=wet)
In the distant oak trial, sampling atlas depth raised the median native silhouette overlap from 0.749 to 0.832. It also increased motion error from 6.5% to 11.3% of the reference crown's covered area. The experiment remains outside the production renderer. The separate cabin study found different sky and bounce deficits around the driver. Its directional transfer needs a full-street check before runtime integration. [Oak motion and occlusion controls](SMARTIMPOSTER_DEPTH_TRIAL.md) · [Isolated cabin lighting](CABIN_APERTURE.md) · [Twelve current cabin measurements across both headings](CABIN_STREET_TRANSPORT.md)
Source `70e10f1` fits the original photographed neck into the hero driver's collar. Six paired captures resolve the overlapping wedge in the side view and retain the frontal pose and environmental controls. [Driver neck and collar](DRIVER_NECK_FIT.md) · [Cabin preview](http://127.0.0.1:5208/?preset=V5&weather=noon)

Source `8de3ee5` gives the woodland around the service lot irregular rooted sward, exposed soil and curled leaf litter, with a regenerated diffuse field. Eight integrated 1080p checks include standing and overhead dry and wet views, the road and water controls, and the driver's approved grip. [Workshop comparisons and draw counts](WORKSHOP_UNDERSTORY.md)

On the registered night paint samples, the second measured coating reduces near-white samples from 239 to 108 in an opaque-buffer projection. The median panel code stays within one level and the road retains its original samples. The approximation changes the following beam contribution only. Test the whole material and daylight reflections in the ordinary renderer before release. [Measured response and exposure controls](HERO_PAINT.md#opaque-night-scene-projection)

The ordinary upper beach has rooted railroad vines and curved grass at the same triangles per clump, with a rebaked BIR2 field. Five full-scene native wet and daylight views passed the registered checks. All 6,494 rolling windows in the completed three-tour 1080p group met 30 fps. The isolated contact study identifies where the vine should reduce light reaching the sand. [Wet and daylight comparisons, bake and route evidence](SHORE_DUNE_VINES.md)

Source `d1c0706` shades the shallow breakers directly on the moving water. The previous strip changed over 20,000 pixels in the lighting and motion buffers even at zero opacity. Both new native views show the foam without the dark band. The measured normal, motion and transport buffers are identical with and without the new breakers. [Standing noon and wet comparisons](SHORE_BREAKERS.md)

The continuous pedestrian joint study improves the visible arm and trouser contours in both close views. The compact shader version clears all 6,624 rolling windows at 30 fps or above. Its first station traversal has a 116.6 ms interval at the same pose where the matched released build has a 100.0 ms interval. Both station runs miss the percentile limits. The study stays isolated while that failure is traced. [Independent comparisons, all frame intervals and source archives](RESIDENT_JOINTS.md)

The independent review of delivered source `a19b48d` scored four of the ten reference categories at 3/5 and six at 2/5. Each needs 4/5. The broad bank, wet forecourt, bright rear panel and cabin lighting remain visible weaknesses. [Current preflight](COASTAL_PREFLIGHT_A19.md) | [48 ordinary views, ten longer settles and three recordings](COASTAL_COMBINED_GALLERY.md) | [Previous e1 review](COASTAL_PREFLIGHT_E1.md)

| Area | Latest measurement | Status |
| --- | --- | --- |
| Windshield | All 5,701 eligible samples and 7,716 absences passed the registered static and moving vehicle controls. On the articulated driver, 11 of 11 rays had seen exterior light through the moved arm. Refitting to the posed triangles on the first render closed all 11. [Whole-pane and articulated controls](WINDSHIELD_RAY_VISIBILITY.md) | Registered optics PASS. Final integrated motion and cost UNVERIFIED. |
| Driver in the cabin | The ordinary shader's direct-sun absolute error fell from 0.2110 to 0.0666 across 418 held-out samples. The isolated full-head aperture trial passes all twelve static direct-sky luminance checks with a 9.72% maximum normalized absolute error. In the two noon views, total diffuse indirect remains 40.83% and 26.56% high with the production bounce. Same-bundle controls confirm both posed hand meshes match. [Ordinary direct sun](DRIVER_CABIN_LIGHT.md) · [Native full-head aperture and bounce decomposition](CABIN_NATIVE_DAYLIGHT.md) | Static daylight aperture passes. Bounce, continuous route coverage, runtime cost and integration remain open. |
| Oak | The split chart passes all nine static bark regions. The corrected overcast upper region reaches 14.26% normalized absolute error. Rejected textures and the unavailable-bank endpoint retain the ordinary shade and geometry. One overcast orbit held the same 16.7 ms median interval. A separate instrumented median GPU span changed from 16.45 to 16.52 ms. Matching the previous wind during the sunset-to-overcast return reproduced all 8,440 registered resolved-light and velocity pixels in both arms. [Static matched reference](OAK_CURRENT_STREET_REFERENCE.md) · [Transition, replay chronology and cost](OAK_TRANSITION_AND_COST.md) · [Foliage in motion](FOLIAGE_TEMPORAL_RESOLVE.md) · [Exact second wind phase](OAK_MOVING_WIND.md) | Static bark, fallback, registered weather return and settled crown checks pass. Both wind poses match the independently reconstructed geometry. The first-view atmospheric repeat still differs. Matched moving light and production integration remain open. |
| Interactive performance | The shoreline release passed all 6,494 rolling windows in its complete three-tour group. Its focused station matched all 480 earlier scene witnesses and measured 50.0–50.2 ms p95. The stable-name shadow experiment missed the warmed full-route gate in two independent series. [Shoreline tours and station](SHORE_DUNE_VINES.md#foreground-route-and-loading) · [Earlier tours and hold decision](STATION_SHADOW_TOUR_GATE.md) | Full routes passed with the declared timer allowance. The focused station remains below target. The shadow-only geometry pilot removed 97.86% of repeated vertex-list rebuilds while matching the registered depths, with the full 1080p pilot pacing still incomplete. [Geometry trial and ordinary timing](STATION_SHADOW_GEOMETRY_PACING.md) |
| Loading | Matched cold/warm medians for the ordinary renderer were 49.876 and 37.114 s. The held shadow experiment reached 40.731 and 31.726 s. [Twelve native trials and stage timings](STATION_SHADOW_CASTERS.md#matched-harbor-loading) | Current production exceeds both loading targets in these trials. |
| Coast | The surface wake has open water between foam rafts, and the shallow breakers no longer write a dark strip into the water. The repaired deck covers the bow, sides and transom. All 6,380 footprint rays hit the dry shell. The minimum sampled clearance above the moving waves was 23.0 cm across six weather conditions. [Breakers](SHORE_BREAKERS.md) · [Wake](#breaking-up-the-propeller-wash) · [Repaired boat and motion](#launch-cockpit-and-transom) · [Directional visibility around the launch shadow](WATER_SHADOW.md#finite-solar-disc-on-the-current-coast) | Hull coverage and paired shoreline buffer checks PASS. Wider visual review remains open. |

## Current work

1. Trace the registered production street in Cycles and compare bark in backlight, front light and overcast. Check each foliage processing step against the verified emission matte. Keep both polarities and all eight rectangles.
2. Inspect the wet bank at standing height, the workshop from above and the ordinary street. Compare the actual ground between clumps, leaf attachment and transitions out to the sand. Repeat the paired-ray shoal check on the integrated scene during ordinary coastal motion.
3. Check close cabin lighting against resolved sun rays and across camera cuts. Confirm exterior daylight stays blocked by the posed driver. Keep far-camera illumination in the control set.
4. Use the native draw traces for the slow tour section to test changes to submission. Retain every interval, the three full runs, all rolling windows, and the separate six cold/warm navigations on the integrated build.

### Screen-edge darkening over the shoal

The upper and lower rows show the same sea rays at the same time, with a horizontal lens shift that moved the viewport boundary 288 pixels. On the ordinary `ca68956` build, one pixel from the edge the median primary-pass luminance fell by 0.021 on the left and 0.032 on the right across 49 rows. At 25 pixels the biases were both below 0.001. The primary attachment already contains the strip before indirect post-processing and temporal resolve. The fixed-pose repeat and all tested distances are recorded. A material-component build changed the edge even with its controls set to ordinary shading, so it cannot establish a shipping correction. [Measurements and registered camera](media/coastal-candidate/shoal-screen-edge.json)

![Paired native water crops near opposite screen edges](media/coastal-candidate/shoal-screen-edge.jpg)

The water shader now evaluates transmitted seabed light before starting the screen-space reflection search. The generated fragment program writes the transmitted value before the first viewport-dependent loop exit. Across offsets 1, 3, 6, 9, 12, 18 and 25 pixels from each side, the repaired median primary bias was below 0.00046 in every column. The median display difference was zero in each column. At one pixel from the edge the former display biases were −14 and −25 code levels. The boat, camera, exposure, water optics, roughness and reflection search were held fixed. The interior of the frame excluding its outer 50 columns differed by at most one 8-bit level per channel at the 99th percentile. [Both hardware recordings and matrices](media/coastal-candidate/shoal-edge-repair.json)

![Both screen edges of the same production shoal before and after correcting the seabed evaluation](media/coastal-candidate/shoal-edge-repair.jpg)

### Land cover experiment

The workshop and bank holdouts show flat, open grass beyond the rooted strip, with isolated crowns and little transition from turf to the sandier bank. Test whether mapping the measured crown footprints and the exposed dune margin to separate photographic ground surfaces gives the broad bank visible soil and litter transitions while preserving the managed turf and worn paths. Use the existing CC0 2 m Leafy Grass scan and 15 m Aerial Grass Rock scan at their survey scales. Compare the same wet bank, overhead workshop, V1, and V2 views. Reject a conspicuous material boundary, tiled pattern, change in shoreline/wet-road controls, or missing shader inputs. Continue with rooted mid-distance plant groups where a surface change leaves visible blades disconnected from the ground.

The independent night drive also exposed repeated bright horizontal marks under the hero rear bumper in motion. Preserve that recording and reproduce the effect in matched motion before editing the night lighting.


### Wider bank at standing height

The three frames use the same wet camera, projection, exposure, time and native render dimensions. The lower panels show the same pixels at their original scale. The horizontal layer trial breaks into pale flakes. Tracing the photographed blades onto folded shoots restored a continuous silhouette into the soil. The new clumps still recur at a similar size, and the open ground between them has little relief. Both alternate builds remain studies. The next controlled comparison changes the soil distribution where the pavement gives way to the unmanaged bank. [Frame and bundle fingerprints](media/coastal-candidate/bank-trials.json)

![The earlier bank and two registered grass experiments, with native close crops](media/coastal-candidate/bank-trials.jpg)

### Soil between the bank plants

The production bank now shows exposed soil and short growth between the taller blades. At the wet standing camera the previous broad olive patches break up into brown soil, stones and green islands. At noon the overhead view retains the road, sidewalk and sandy margin around the same plants. The new surface follows the transition from mown ground to the unmanaged bank. The 1.30 m soil survey and 3.001 m litter survey supply registered color, relief, normals and roughness. The production lighting field was regenerated with their mean diffuse response. The geometry and broad vegetation mask fingerprints matched the previous bake.

The matched builds at native 1920 × 1080 include the same fleet and vegetation. The texture arrays add 32 MiB at full mip coverage for the three extra pigment and response layers, and the referenced ground-scan files grew by 10.26 MB before cache sharing. Integrated loading and tour timings remain to be repeated. Individual thin blades still dominate the foreground. A separate dense Bermuda-grass trial submitted 31.08 million triangles in this view and offered too little visible benefit. Its geometry was rejected. [Registered frames, bundles and geometry counts](media/coastal-candidate/bank-soil.json) · [Integrated change](https://github.com/RobVanProd/project-boita/commit/920f98b)

![Wet bank, native foreground detail and the same overhead road at noon](media/coastal-candidate/bank-soil.jpg)

### Grass-to-ground contact

An independent vertical ray through each of 164,863 production instance origins found 12,335 more than a centimetre above the terrain and 13,353 more than a centimetre below. The most deeply buried origin was 11.43 cm beneath the surface. The meadow, dune, photographic verge, rosette and pennywort placements had sampled the continuous design height between terrain vertices. The renderer draws triangles across those vertices. The bank runners already used triangle heights.

Low plants now sit on the drawn triangles and use the local triangle heights for orientation. The same 164,863 origins all fall within 0.002 mm of their independently raycast surface. In the standing-bank window, 516 of 6,062 origins previously exceeded one centimetre, and zero do after placement. These distances establish root contact. Blade shape, visible soil coverage and distance transitions need their own comparisons. [Counts by plant group](media/coastal-candidate/ground-contact.json) · [Reproducible survey](../bench/transport/ground-contact.ts)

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


### Water surface and transparent wake

In the fixed noon boat camera, hiding the wake geometry removed a dark rectangle. Keeping the same ribbons drawn at zero opacity left every sampled pre-GI channel identical to hidden water. The transparent fragments still wrote their packed reflectance, normals and diffuse-light data over the water. That changed the lighting pass at 143,879 of the 255,600 pixels in the registered region, using a 0.002 linear threshold. The two upper crops show these controls.

The water shader now evaluates foam coverage from the launch's emission history. It mixes the light scattered by bubbles with reflection and transmission on the same wave surface. A two-channel 384 × 384 texture replaces three transparent ribbon draws. The 25 cm grid follows the launch with fixed world alignment, and reconstructs the same trail after a time seek. The lower pair shows the original wake and the surface treatment at the same native noon camera and time. The white core is still too continuous in parts of the trail. The shallow shoreline breakers have their own native control. [Shoreline comparisons](SHORE_BREAKERS.md)

![Hidden and zero-opacity wake controls above the two rendered wakes](media/coastal-candidate/wake-surface.jpg)

The source capture uses bundle `5c695007` from `976ff3a`. The experimental surface build uses `dbaeec7e` with the same starting scene and private fleet. Both ran at 1920 × 1080 on the RX 7800 XT. The surface still settled for 64 callbacks. The three ribbon controls share a fixed 32-phase sequence. The buffer calculation compares only those three matched controls. [Full hashes and per-channel errors](media/coastal-candidate/wake-buffers.json) · [Capture](../bench/transport/wake-buffers.mjs) · [Scoring and crops](../bench/transport/score-wake-buffers.py)

### Workshop apron and woodland

The overlook previously showed almost uninterrupted asphalt between the workshop and the road. Three local repairs now expose a second aggregate mix. The approach paths and service stalls determine the tire polish and oil absorption on the same pavement. An empty galvanized bunk trailer sits on its tires and jack in the turning apron. Its frame, axle, bunks and winch post cast shadows through the ordinary scene renderer.

The surrounding live oaks use the photographed twig sprays already visible on the station specimen. The sea grapes have alternating, folded leaves joined to woody shoots. The photo supplies the outline and pigmentation of one leaf. Its repetition remains visible in some crowns. The first woodland experiment brought the static field bake to 7,356,363 triangles. Tapering the fine woodland twigs to three faces brought it to 3,915,686 while retaining the specimen's full scaffold. These are bake input counts. The road and workshop still need native frame-time measurements with the revised foliage.

![Registered workshop camera, with an enlarged apron crop on the lower row](media/coastal-candidate/workshop-canopy.jpg)

Both panels use the same native High WebGPU camera, weather and time. The right panel is the clean production build of e33af2d with compact woodland geometry, the corrected pavement and the complete local City Sample fleet. The bank, workshop and V2 road captures all loaded successfully. The release bake includes the measured sea-grape cutout and the registered yard pigment. [Image fingerprints and bake census](media/coastal-candidate/workshop-canopy.json) · [Field provenance](../public/assets/lighting/provenance.json) · [Sea-grape source and derivative](../assets/sea-grape.json)

### Breaking up the propeller wash

The clean surface-integrated wake still produced a long, nearly white stripe astern. A trial with folded procedural noise broke it into conspicuously similar swirls. The released material samples the shapes of foam rafts from a photograph of a propeller wake. Its scalar coverage mixes locally lit bubbles with the existing moving water. The narrower propeller core follows the same emission history. The source scale and bright/clear endpoints are empirical.

![Noon wash before and after, same boat, camera and simulation time](media/coastal-candidate/propeller-wash.jpg)

In a 52,588-pixel strip astern at 1920 × 1080, pixels above 0.60 display-linear luminance fell from 74.4% to 31.8%. The registered clip shows openings in the wash as the launch turns. This measures the white stripe in this view. A physical foam fraction, the shoreline breakers and the heavy tour cost require separate checks. [Capture and region](media/coastal-candidate/propeller-wash.json) · [Six seconds in motion](media/coastal-candidate/propeller-wash.mp4) · [Image credit](ASSET_LICENSES.md#propeller-wake-coverage)

### Driver contact with the steering wheel

The sleeve, elbow, wrist and fingers now move on a continuous skin. Both hands follow the actual cross-section of the imported steering wheel as it turns. This includes the flattened portion of the wheel. Nine interpolated grip shapes allowed the fingers to pass over 12 mm into the rim between their fitted poses. The released fit samples the two rim meshes together and adjusts the pads as a hand changes its contact point.

An independent triangle-distance check sampled both hands at 55 wheel angles spanning −2.8 to +2.8 radians. None of the 188,210 sampled digit vertices fell inside the rim. Each finger came within 3.38 mm or less at every sampled pose. Of 325,160 triangle centroids, 21 fell inside, to a maximum depth of 0.36 mm. Contact between samples and real-time cost require separate checks. [Summary](media/coastal-candidate/driver-grip.json) · [Per-pose results](media/coastal-candidate/driver-grip-poses.json.gz) · [Mesh and texture credits](ASSET_LICENSES.md#driver-arms-and-hands)

Rebuild the fitted geometry and reproduce the measurement from the project root.

```sh
python scripts/build-driver-grip.py bench/results/driver-input src/world/driver-grip.json public/assets/driver/hand-albedo.jpg
node --import tsx bench/transport/driver-rim-contact.ts bench/results/driver-input/grip-digits.json bench/results/driver-input/rim-poses.json 55
```

![Previous and current driver hands at the wheel, photographed from the same V5 cabin camera](media/coastal-candidate/driver-grip.jpg)

These native V5 noon crops show the previous segmented arms and the fitted skin in the ordinary High render. The bend at the wrist and the gaps between individual fingers are visible at the same angle. Broad shadow bands across the sleeve and forearm remain under investigation. Both captures used the installed fleet, 64 settling frames and the same frozen time. Intervening scene changes also affect the image. [Native image hashes and camera settings](media/coastal-candidate/driver-grip-captures.json)

### Launch cockpit and transom

The earlier wake video shows water through the tip of the bow, inside the opposite rail and between the stern floor and outboard. Two rectangular deck pieces left parts of the hull uncovered. The production launch now has a moulded cockpit liner that joins the outer hull along its full outline. The raised casting deck meets the bow, and a closed motor well carries the transom brackets. The join uses the same cross-sections on both sides.

![Native noon V4 camera, same simulation time, earlier and closed hull](media/coastal-candidate/launch-shell.jpg)

In a 6,380-ray survey across the footprint, 1,429 earlier sightlines passed through or below the expected dry surface. All 6,380 hit the repaired boat above the registered height. A separate regression checks that every edge of the combined painted shell and moulded liner joins two opposing triangle edges, with outward winding and no degenerate faces. The registered camera, oblique launch view, overhead shoal view and real-time turn used native High on the RX 7800 XT. [Corrected six-second turn](media/coastal-candidate/launch-shell.mp4) · [Capture fingerprints and region counts](media/coastal-candidate/launch-shell.json) · [Survey script](../bench/transport/launch-coverage.ts) · [Geometry regression](../tests/launch-shell.test.ts)

Across one full turn of the route in each of the six weather presets, the smallest measured separation between the new liner and the moving water was 23.0 cm, in overcast conditions. The sample grid covers the moulded floor and the slope up to the gunwales. The noon test additionally samples the published six-second turn at 60 Hz. [Water clearance by weather](media/coastal-candidate/launch-freeboard.json) · [Reproduce the measurement](../bench/transport/launch-freeboard.ts)

The clean integrated `b85f13d` build repeated the overcast shoal check at native 1920 × 1080. Across the 14 tested edge offsets, the maximum absolute signed median was 0.000450 in scene-linear luminance. All 14 signed medians at display output were zero. The terrain and boat remained in the ordinary rendering path for each registered camera. [Integrated measurements and four registered frame hashes](media/coastal-candidate/shoal-integrated.json)

### Workshop roof at the service lot

The workshop's repeating green seams broke into dark dashes at the overhead camera. Its replacement follows the cross-section of a 1.8 m survey of weathered corrugated iron. Each sheet has a continuous rib profile under its photographed pigment. The asset retains the survey's roughness and metallic response. Removing the folds from the normal texture before applying it to the geometry reproduces the source normal with 0.14 degrees median and 0.29 degrees p99 angular error at the source texels. [Source and input fingerprints](../assets/workshop-roof.json) · [Survey preparation](../scripts/build-workshop-roof.py)

![Workshop before and after, with the same noon camera and full-scale crops](media/coastal-candidate/workshop-corrugation.jpg)

The first image comparison held the earlier light field fixed to isolate the roof. The panels above repeat the comparison with the clean integrated build at `87ac80d` and its regenerated field. Both renders used 1,372 draw calls in this camera. The new geometry added 39,440 submitted triangles across the measured passes. The updated field includes the actual geometry and diffuse pigment of the roof. Some oxidised surfaces in this material return diffuse light even with the metalness multiplier set to one. The measured blue response channel averages 0.003948 across the source image. The baker now reads those linear values before integrating diffuse return. The production oak material and the bank planting inputs retain their previous fingerprints. [Camera, capture and reconstruction measurements](media/coastal-candidate/workshop-corrugation.json) · [Production bake](../public/assets/lighting/provenance.json)

The same build repeated the marked launch view and the low front-on boat camera at native 1080p. The bow floor, far side and motor well remain continuous in the overhead crop. [Original and integrated launch](media/coastal-candidate/launch-integrated.jpg) · [Registered image and build hashes](media/coastal-candidate/launch-integrated.json)

### Parking paint at the service yard

The eighteen bay dividers previously sat six millimetres above the asphalt and covered its cracks with a continuous strip. They now follow the pavement surface. Each 85 mm stripe breaks over the raised aggregate and wears along the path into the bay. Shell deposits cover parts of the paint near the wheel stops. The mask covers 5.391 m² across all eighteen dividers. The diffuse lighting bake integrates this same mask into square-metre reflectance samples.

Four matched native 1920 × 1080 captures use the same camera matrices, sun, sky, wind, exposure, output transform and weather for each pair. The overhead camera approximates the vehicle scale of the workshop reference. At standing height the worn ends and individual gaps are visible in noon and wet overcast light. The wet surface still has a broad highlight and the close dry aggregate looks soft. The isolated comparison holds the previous probe field fixed. The integrated build includes a regenerated field. [Dry and wet comparison](media/coastal-candidate/service-yard-paint.jpg) · [Camera and image fingerprints](media/coastal-candidate/service-yard-paint.json) · [Source scan and coverage by square metre](../assets/service-yard-paint.json)

### Aggregate at standing height

The previous bay surface showed large soft patches at eye height. Its site pigment map has one texel per 50 mm, and its fine colour term retained little of the asphalt photograph's measured contrast. We separated the photograph's linear reflectance at a 25 mm Gaussian scale and applied its fine component to exposed binder. The three-metre repeat matches the existing surface normals. The mean fine multiplier is one. Loose gravel covers the underlying binder according to the yard survey. The existing response texture stores the multiplier alongside its normal and roughness channels. The shader uses the same texture fetches as the painted-pavement control.

In the same 640,651 bay pixels, the correlation of fine image detail with the registered source photograph rose from 0.383 to 0.874 at noon and from 0.326 to 0.595 in wet overcast light. Mean display-linear luminance moved from 0.1611 to 0.1588 dry and from 0.3151 to 0.3144 wet. These are measurements of the displayed material and its registration. They do not supply an outdoor radiometric calibration. The photograph now resolves individual stones and fissures in the native crop. A separate angular repair strip remains visible across the lower foreground. The fixed comparison holds the original lighting field constant. The production field integrates each fine scan footprint before averaging the pigment returned by each square metre. [Fixed views and native crops](media/coastal-candidate/service-yard-aggregate.jpg) · [Camera, source and measurement receipts](media/coastal-candidate/service-yard-aggregate.json) · [Repeat the comparison](../bench/transport/yard-grain-score.py)
