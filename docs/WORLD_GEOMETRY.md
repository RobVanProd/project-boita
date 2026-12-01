# Built-world geometry and motion evidence

## What this evidence establishes

The road, parking lot, buildings, utility line, timber docks and vehicles are runnable authored geometry. Their source is under `src/world/`. Native Canvas generates the original siding, wood, concrete, dashboard, licence plate and signage maps. Road asphalt uses the separately acquired CC0 Poly Haven `asphalt_02` maps; see the asset licence register and acquisition hashes.

This document records geometric checks. It does **not** establish image quality, correct light transport, hardware performance, or parity with the supplied reference. Those require actual scene captures and the project validation protocol.

## Physical layout

- The 330 m coastal road segment has two 3.45 m lanes through its main portion. At each end, paved turnaround bulbs keep demo traffic on a closed route within the same footprint.
- Each bulb has 8.85 m pavement radius; vehicle centre paths turn at approximately 7 m radius. The lane offset widens gradually over the final 30 m approach.
- The west service lot has a graded 2.65 m terrain base, parking stalls and local repairs. The Tidehouse marina has a separate graded pad, foundation, porch, doors, roof seams, window openings and room depth.
- Docks connect the coast to actual timber slip fingers with piles and fenders. Utility poles reach 10.9 m and carry continuous sagging conductors.
- The eight sedans are original models with wheel-arch cutouts, separate wheels, sloped glass, body-panel seams, seats, a dashboard, mirrors and lamp geometry. A simple resin mannequin provides a cabin pose/contact test; it is not a photoreal human asset.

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

## Cabin camera clearance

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

`getChasePose(time)` now follows the actual hero route. It uses a short, deterministic camera lag, a 7.6m trailing offset, a 2.35m eye offset above the vehicle floor, a short route look-ahead and a 56° vertical field of view. Camera changes do not alter vehicle time or reset the traffic route.

These changes still require fresh visual captures. Added geometry changes the counts above; use current diagnostics for current counts. The crowned roof changes precise height slightly; the automated physical-dimension bounds remain the acceptance check. The curved windshield also changes the exact forward ray distance while the camera's roof and headrest clearances remain unchanged.

## Repeat the checks

Run `npm test`. The assertions in `tests/world.test.ts` exercise trajectory closure, travel-distance continuity, turn speed/acceleration, plant exclusion, actual sedan dimensions, tire-floor contact, cabin sight clearance and full settlement finite geometry/provenance.

The sedan test generates real Canvas pixels and uses actual model vertices. The settlement geometry test replaces only `TextureLoader` byte loading; it does not replace scene geometry or validation results. The asset and rendering workflows must independently verify loaded texture bytes and final images.

## Remaining visual and engineering limits

- No conclusion about reference parity follows from these numeric checks.
- The original sedan and mannequin are compact procedural assets; close-up art quality needs direct visual review.
- The built environment currently uses static material batching, without spatial cell streaming or mesh LOD. Large batches can reduce culling precision.
- The glass uses a transparent physical material; transmission, reflections and cabin exposure need inspection in the active renderer.
- Wood/siding/concrete map generators provide authored surface variation but do not replace a full scanned-material/asset pipeline.
- Vehicle motion follows the showcase route. Interactive driving and collision response require a separate control/physics layer.
