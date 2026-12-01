# Built-world geometry and motion evidence

## What this evidence establishes

The road, parking lot, buildings, utility line, timber docks and vehicles are runnable authored geometry. Their source is under `src/world/`. Native Canvas generates the original siding, wood, concrete, dashboard, licence plate and signage maps. Road asphalt uses the separately acquired CC0 Poly Haven `asphalt_02` maps; see the asset licence register and acquisition hashes.

This document records geometric checks. It does **not** establish image quality, correct light transport, hardware performance, or parity with the supplied reference. Those require actual scene captures and the project validation protocol.

## Physical layout

- The 330 m coastal road segment has two 3.45 m lanes through its main portion. At each end, paved turnaround bulbs keep demo traffic on a closed route within the same footprint.
- Each bulb has 8.85 m pavement radius; vehicle centre paths turn at approximately 7 m radius. The lane offset widens gradually over the final 30 m approach.
- The west service lot has a graded 2.65 m terrain base, parking stalls and local repairs. The Tidehouse marina has a separate graded pad, foundation, porch, doors, roof seams, window openings and room depth.
- Docks connect the coast to actual timber slip fingers with piles and fenders. Utility poles reach 10.9 m and carry continuous sagging conductors.
- Seven background cars are original sedans with wheel-arch cutouts, separate wheels, sloped glass, panel seams and cabins. The hero uses a licensed, unbranded Car Concept model with an actual detailed interior. An original resin mannequin provides its cabin pose/contact test; it is not a photoreal human asset.

## Licensed hero asset

The first close roadside and cabin software captures showed that the procedural hero remained visibly faceted and its interior lacked detail. The hero now uses **Car Concept**, converted and optimized by **Eric Chadwick, ©2024 Darmstadt Graphics Group GmbH**, under **CC BY 4.0**. The original concept model was released as CC0 by UnityFan. Primary attribution, the full licence and source links ship beside the asset in `public/assets/vehicles/carconcept/`.

The selected upstream source is [KhronosGroup/glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept), pinned to commit `e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea`. `asset-manifest.json` records byte sizes and SHA-256 hashes for every retained file and the primary upstream README/licence evidence. `scripts/import-carconcept.py` reproduces the derived subset from that exact checkout.

The upstream licence excludes logos and trademarks. Visual inspection found the marks in **three** images: the badge atlas, sidewall colour and sidewall normal map. `Khronos_C.jpg`, `Tireside_C.png` and `Tireside_N.jpg` are absent from the shipped asset. All corresponding texture references are removed; old logo emissive factors are set to zero. The registration graphic and moulded tire-sidewall normal are original BIOTA procedural graphics. The selected material set has no optional iridescence variants. The source binary contains vertex/index data, not embedded image data.

| Asset measurement | Result |
| --- | ---: |
| Source scene nodes / glTF mesh definitions | 101 / 97 |
| Imported render meshes | 109 |
| Imported triangles before the original mannequin | 213,347 |
| Derived asset, maps, notices and manifest | Approximately 9.60 MB |
| Runtime length | 4.8000 m |
| Width including mirrors | 2.5754 m |
| Height | 1.2656 m |
| Front-to-rear axle distance | Approximately 3.084 m |
| Tire rolling radius | Approximately 0.4230 m |

This is a low three-seat concept coupe with a central driving position. Its proportions are preserved rather than stretched into a sedan. Its full conservative footprint fits the paved turnarounds. The normalizer converts the source Y-up world transforms into car-local metre geometry and preserves all UV sets, tangents and material groups. It removes the upstream front-wheel display steering pose, then creates separate steering and rolling pivots. Calipers steer with the wheel hub while the tire, rim and disc rotate. Front wheel angles follow the turn radius with separate inside/outside angles; the cabin steering wheel also moves.

`prepareVehicleAsset()` must finish before `createVehicles()`. Browser loading uses the checked-in glTF and external image files. Native diagnostics inject buffer reads and image decoding only; the same Three.js glTF parser, geometry, materials and normalization run in both. Failures carry an explicit diagnostic; the application and benchmark reject an unavailable licensed hero. A shared post-parse check rejects every missing required texture or zero-size decoded image before either imported asset becomes ready. Targeted tests load the actual car/tree models while one image read fails, exercising the browser loader's real null-texture fallback. The original sedan remains available as the world-constructor fallback for an explicitly failed load, never as a successful asset substitution.

### Imported cabin clearance

The initial imported cabin capture still showed too much headliner. Its camera moved 0.33 m forward and to the other passenger shoulder, placing the driver on the left of the frame. It now sits at car-local **(−0.52, 1.02, 0.08) m**, aimed at **(0.10, 0.94, 1.80) m**. Two-sided intersections use the actual imported geometry and original fitted mannequin:

| Direction | Clearance | First surface |
| --- | ---: | --- |
| Toward passenger door | 0.5001 m | Door trim |
| Up | 0.1517 m | Interior pillar/headliner |
| Rear | 0.6608 m | Rear seat back |
| Camera sight direction | 1.5516 m | Windshield |

All four rotated tires had their lowest vertices within **0.00008–0.00098 m** of the vehicle contact plane at the shared comparison time. These are geometric checks, not an image-quality claim. Native roadside, chase and cabin captures are required to assess the new materials and framing.

The subsequent native development captures `native-v0-licensed-hero` and `native-v5-cabin-framing` rendered without reported WebGPU errors. The chase shows the curved car body on the main road; the revised cabin view places the mannequin to the left, exposes the steering and controls, and reduces the former large headliner area. These are software-renderer visual diagnostics. The mannequin remains an intentionally simple resin material test, and the images do not establish reference parity or hardware performance.

## Detailed coastal tree import

The primary Poly Haven file manifests for `island_tree_01`, `island_tree_02` and `tree_small_02` were inspected before downloading geometry. Their public glTF packages contain only LOD0: approximately **1.599 million**, **1.072 million** and **2.062 million** triangles respectively. An asset-level LOD flag therefore does not imply that the glTF download contains those LODs.

The selected **Island Tree 02**, by **Rob Tuytel and Rico Cilliers**, is released by [Poly Haven under CC0](https://polyhaven.com/a/island_tree_02). Its verified 38.8 MB source Blender file contains an authored static LOD1 with **322,050 triangles**. A deterministic Blender 4.3.2 collapse derives the shipped **95,000-triangle** mesh. The full source Blender file stays outside the distributed application.

| Derived part | Triangles |
| --- | ---: |
| Leaves | 79,202 |
| Branches | 13,821 |
| Scanned trunk | 1,977 |
| Total | 95,000 |

The source material assignments and UVs remain intact. The isolated source tree is approximately **4.057 m wide × 3.405 m tall × 4.074 m deep** after conversion to Y-up. The runtime roots it at Y=0 and does not scale it from catalog dimensions, which included side-by-side source LOD display objects.

The leaf diffuse and scalar alpha are packed into one RGBA image. RGB retains the source JPEG decode; the 16-bit alpha is rounded linearly to 8-bit, without a colour-space transform. The glTF explicitly declares `MASK`, **0.45 cutoff**, and double-sided leaves. Normal and packed ambient/roughness/metallic maps retain their original bytes. The nature system owns the coverage-preserving mip chain and shared wind deformation.

`src/vegetation/licensed-tree.ts` exposes asynchronous preparation and a synchronous three-mesh clone. Native diagnostics inject only buffer/image IO. `tests/world.test.ts` hashes every retained tree file, loads the actual buffer and image data, verifies the 95,000-triangle budget and metre bounds, and checks leaf coverage, colour spaces and the authored 15×3.4 branch texture transform.

`scripts/import-island-tree.py` downloads only the manifest's pinned, hash-checked source files, then invokes `scripts/export-island-tree.py`. It requires Blender 4.3.2, NumPy and Pillow as **offline authoring tools**. An isolated rebuild reproduced all **15** shipped files, including the manifest, byte-for-byte. This does not establish the derived canopy's perceptual quality; scene images still need review at ground and aerial views.

## Initial construction audit

An actual construction run used native Canvas and mocked only external texture byte IO. All geometry builders, material assignment, static merging and world transforms ran unchanged. The validation code scanned every geometry attribute and object transform.

| System | Meshes after static batching | Triangles | Geometry errors | Asset-record errors |
| --- | ---: | ---: | ---: | ---: |
| Settlement | 34 | 549,652 | 0 | 0 |
| Eight vehicles and cabin | 308 | 230,052 | 0 | 0 |

These initial counts precede the native-image-driven art revision below. They describe submitted source geometry, not measured draw calls or per-frame GPU work. Frustum culling, shadows and renderer passes can change actual work. Fine timber boards, roof seams and bevels account for much of the static triangle count. The vehicle meshes retain moving wheels and steering rather than merging the entire car into one static object.

Precise vertex bounds for the hero sedan, including mirrors and plates, were **2.3692 m wide × 1.5403 m high × 4.8300 m long**. The lowest tire vertex lies 0.000183 m above the model floor plane. Conservative transformed mesh AABBs produce a larger height when wheels rotate; use `Box3.setFromObject(object, true)` when checking authored size.

## Continuous traffic

`createTrafficRoute(layout)` builds one closed Catmull–Rom path. Its sampled arc-length and travel-time tables let wheel rotation use distance travelled while vehicles reduce speed before each tight bend. Phase offsets spread vehicles along the loop. Equal mean route speeds prevent a faster car eventually driving through a slower car in this minimal traffic model.

The geometric sweep at 60 Hz measured:

| Check | Result |
| --- | ---: |
| Closed path length | 667.3547 m |
| Complete circuit at 7.3 m/s nominal speed | 115.5409 s |
| Position mismatch after one circuit | 0 m |
| Largest 60 Hz position step | 0.121691 m |
| Maximum sampled curvature | 0.151849 m⁻¹ |
| Speed on the tight bends | 2.774 m/s |

The route maintains continuous accumulated wheel distance across a circuit. It replaces the early implementation's endpoint respawn. The paved bulbs and plant-exclusion strip cover the turn paths. This is lane-following showcase traffic; it does not implement general driving AI, road junctions or collision response to user-controlled vehicles.

## Initial procedural cabin camera clearance

The initial passenger camera intersected its headrest. Geometric ray tests caught that defect before any visual-acceptance claim. The corrected camera sits at local **(0.42,1.32,−0.22)m**, looking toward **(−0.15,1.16,2.10)m**. `getCabinPose(time)` transforms both into the moving hero car's frame.

Two-sided rays from the lens found these first-surface distances:

| Direction | Clearance | First surface |
| --- | ---: | --- |
| Right | 0.3148 m | Side glass |
| Left | 0.8202 m | Driver mannequin |
| Up | 0.0795 m | Headliner |
| Down | 0.6050 m | Seat upholstery |
| Forward along car axis | 0.9155 m | Windscreen |
| Rear | 0.1950 m | Passenger headrest |
| Camera sight direction | 1.0733 m | Windscreen |

The camera therefore clears upholstery and roof geometry, and its central sight line leaves through the windscreen. This does not prove comfortable framing, correct glass/reflection rendering or plausible cabin exposure; those remain visual checks.

## Changes driven by the first native images

The first software-WebGPU V2 and V3 images exposed specific visual defects. They remain diagnostic images, not hardware-performance or reference-parity evidence.

- Dry asphalt looked coarse and too reflective. Its normal strength was reduced, its dry roughness made matte, and the service-lot UVs aligned to the scan's three-metre tile scale.
- The service lot's four-corner boundary left a clean dirt wedge beside the curved road. Its forecourt now follows the actual road edge.
- Painted stripe patterns conflicted with the physical siding-board edges. The redundant texture stripes were removed; geometry keeps the 0.21m board spacing.
- The sedan's flat side caps and roof read as a blockout. Its flanks now have a subdivided convex profile, taper toward the ends, and carry smooth analytic normals. Hood, trunk and roof have shallow crowns; front and rear glazing have curvature. Panel seams and handles follow the new flank surface. The rear-panel gap was closed and the taillamp housing reduced.
- The marina porch and waterfront deck lacked a clear walking connection. A graded slatted approach now links them, with supports and handrails. Mooring cleats, service pedestals and one safety ring occupy specific dock stations.
- A later V3 image exposed a pale rectangular access apron protruding above the shore while its middle disappeared under terrain. The original straight quad was replaced by a narrower 5.4m service/boat ramp that samples actual terrain height, starts at the road edge and continues just below the shoreline water level. Its expansion joints follow the same graded surface.
- A full-HD chase image exposed a sharp brown triangle where the forecourt ended. Replacing the wide opaque shoulder plane alone did not resolve it. Camera rays then established that the exposed patch was flat at Y=2.650 m, with the 2.690 m forecourt above it: a four-centimetre edge, hard square corner and pole shadow created the apparent trench. Both forecourt ends now have real four-metre outside-corner asphalt fillets, graded from 2.690 m to the road's 2.676 m. Their grounded edge faces close the actual pavement thickness. The same curve excludes grass. Gravel uses the verified Sandy Gravel 02 scan and fades onto the grade; static batching preserves its four-channel vertex colour. Regression checks intersect both corner meshes and verify their footprint, grade, thickness and upward-facing normals.

`getChasePose(time)` follows the actual hero route. After the initial framing review, its trailing offset was reduced from 7.6 m to **6.0 m**. It retains the short deterministic camera lag, 2.35 m eye offset above the vehicle floor, route look-ahead and 56° vertical field of view. Camera changes do not alter vehicle time or reset the traffic route.

These changes still require fresh visual captures. Added geometry changes the counts above; use current diagnostics for current counts. The crowned roof changes precise height slightly; the automated physical-dimension bounds remain the acceptance check. The curved windshield also changes the exact forward ray distance while the camera's roof and headrest clearances remain unchanged.

## Repeat the checks

Run `npm test`. The assertions in `tests/world.test.ts` exercise trajectory closure, travel-distance continuity, turn speed/acceleration, plant exclusion, actual imported coupe dimensions, wheel rotation, tire-floor contact, cabin sight clearance and full settlement finite geometry/provenance. At the shared comparison time of 42 seconds the hero is near z=6.14 m, pointing down the main road; the camera preset does not change this phase.

The hero test hashes every retained asset file, loads the actual glTF geometry buffer, decodes the retained texture images with native Canvas, validates material colour spaces and checks that former logo maps and emissive factors are gone. It also generates the original registration and sidewall graphics. The settlement geometry test replaces only `TextureLoader` byte loading; it does not replace scene geometry or validation results. Rendering workflows must independently verify final images.

## Remaining visual and engineering limits

- No conclusion about reference parity follows from these numeric checks.
- Background sedans and the mannequin remain procedural assets; close-up art quality needs direct visual review. The imported hero geometry materially increases detail but is not itself evidence of reference parity.
- The built environment currently uses static material batching, without spatial cell streaming or mesh LOD. Large batches can reduce culling precision.
- The glass uses a transparent physical material; transmission, reflections and cabin exposure need inspection in the active renderer.
- Wood/siding/concrete map generators provide authored surface variation but do not replace a full scanned-material/asset pipeline.
- Vehicle motion follows the showcase route. Interactive driving and collision response require a separate control/physics layer.
