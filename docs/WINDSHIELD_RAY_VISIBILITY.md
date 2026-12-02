# Vehicles reflected across the curved windshield

A passing truck can now cross the outer portions of the windshield, including when the truck itself is outside the camera frame. The near-field mode follows each visible pane fragment’s reflected direction through the actual moving vehicle and the nearby blockers. Uncovered portions retain the street’s existing filtered reflection. The test uses the released Car Concept windshield, City Sample geometry, ordinary pane normals and its calibrated two-interface Fresnel response.

![Paired static-scene and ray-tested vehicle reflections for the same lighting, exposure and pane](media/windshield-rays/windshield-registered.jpg)

The 45° comparison shows the registered off-screen donor. Its full bounding box falls outside the main camera frustum. [Full-resolution static capture](media/windshield-rays/offscreen-static-1080.jpg) · [Same frame with the passing pickup reflected](media/windshield-rays/offscreen-traffic-1080.jpg)

## Visibility under motion

We fixed the 41 × 25 sample lattice, six camera rigs, two donor models, three blocker interventions, seven moving camera and traffic steps, and acceptance limits before implementing the replacement. The thresholds are at least 95% recall and at most 2% false-positive and false-discovery rates in both pane bands. The edge band covers the outer 20% of either projected pane axis. Only unobstructed, on-screen front glass is eligible. The fixture raises and positions the donor to exercise the pane. [Frozen registration](../bench/transport/windshield-registration.json)

| Pane region across 25 poses | Actual donor hits | Detected | False detections | Correctly empty |
| --- | ---: | ---: | ---: | ---: |
| Center | 3,572 | 3,572 | 0 | 4,073 |
| Edges | 2,129 | 2,129 | 0 | 3,643 |

A CPU ray test reads original geometry, full-resolution source alpha and instance transforms. The GPU builds a separate two-level acceleration structure. The visibility measurement changes only reflected donor material from black to white and checks the actual linear scene response. The direct coverage readback independently checks the native reflection target. The seven moving poses measure the first render after the transforms change, with black and white trajectories replayed separately. The 8°, 45° and 70° views each pass in both pane bands. Beauty stills settle for 12 renders. The static black-repeat control records first-draw background changes separately. [Per-pixel witnesses](media/windshield-rays/windshield-witnesses.csv) · [Per-rig results, native coverage and raw pass timings](media/windshield-rays/windshield-registration-results.json)

## What reaches the glass

Within 14 m of the outer pane, opaque donor triangles and static obstructions share the same ray distance. The hit uses interpolated normals on the actual glass, even where its curvature departs from a single reflected camera. Where a donor’s projected surface agrees with the traced depth, its original shaded material supplies the reflected color. On disoccluded surfaces, the tracer uses sampled vehicle paint or texture, an interpolated normal, the directional light and hemispheric fill. The binary visibility study establishes location, coverage and update timing. Absolute radiance in the latter approximation still needs a matched lighting comparison. Coverage cutouts use 256-pixel tiles. Dynamic deformation of foliage blades and transparent blockers are outside the optical test.

The high and inspection WebGPU profiles select curved rays on ordinary navigation. The mobile profile and compatibility renderer keep the static environment. Use `?windshieldReflections=off` for a static control and `?windshieldPreparation=off` to reproduce demand creation on a desktop WebGPU profile. The earlier single-layer experiment remains accessible with `?windshieldReflections=near`. Its registered pickup test detected 85% of central and 43% of edge hits. [Earlier comparison](WINDSHIELD_NEAR_FIELD.md)

## First close view after navigation

Two fresh foreground Chrome launches opened the same wide V1 view on the RX 7800 XT at 1920 × 1080. The test then moved to the central registered pane and vehicle pose and sent the complete production pipeline through the queue eight times. The first row is the first eligible frame. Instrumentation times the reflection method inside the ordinary frame; the queue-drain value includes all submitted work for that frame.

| First eligible frame | Demand creation | Prepared during visible loading |
| --- | ---: | ---: |
| Reflection CPU submission | 562.0 ms | 9.1 ms |
| Whole-frame CPU submission | 579.0 ms | 27.0 ms |
| Whole frame through GPU queue drain | 1,701.2 ms | 41.2 ms |
| Next seven queue-drained frames | 24.7–29.3 ms | 24.7–27.5 ms |

The explicit preparation block took 5.485 seconds. It builds immutable triangle indices for all production vehicle variants, including close panels, and submits both reflection passes before readiness. Proxy culling settings are restored and the user camera keeps its pose. The remainder of first-draw preparation differed between launches. Navigation start to completion of the reported initial visible-path draw was 29.92 s with demand creation and 33.02 s with preparation, a +3.10 s difference for this one local pair. The prepared table used 82.0 MB of geometry records in a 128 MiB allocation on CPU and GPU when the pane first entered view. Spatial bins retain instance indices and reconstruct only nearby transforms. [Native first frames, loading measurements and bundle](media/windshield-rays/startup-pair.json)

## Working memory and per-frame submission

A clean checkout of 840110b selected curved rays at 1080p on ordinary high-profile navigation. That version retained its loading-time instance table, so each approximately 10 KiB instance update uploaded a 2 MiB backing texture. The production revision now releases that temporary table before readiness, initializes a 64 KiB instance texture for driving, and caches conservative bounds for nearby immutable scenery. Every frame still checks current donor transforms, visibility and individual geometry bounds. Reserving large geometry textures in smaller increments and uploading the populated fleet and scenery together reduces spare backing storage.

| Same registered close view | 840110b | Compact storage |
| --- | ---: | ---: |
| Used geometry records | 82,003,360 bytes | 82,003,360 bytes |
| Allocated geometry table, per CPU/GPU copy | 128 MiB | 95.44 MiB |
| Per-frame backing texture in this view | 2 MiB | 64 KiB |
| First complete frame, through queue drain | 44.7 ms | 42.8 ms |
| Median reflection submission, next seven frames | 3.8 ms | 1.5 ms |
| Measured preparation | 5.503 s | 5.512 s |

The compact build reproduced all 13,417 registered coordinates, individual hit decisions, bounding boxes and centroids. Its separate 32-frame near-view sample measured 1.20 ms median CPU and 4.85 ms of active GPU passes. These are single paired local sessions. A four-thread CPU reference job was suspended during the compact readiness run, so the table is strongest evidence for the exact memory reduction and geometric equivalence. [Clean-revision metadata, compact measurements and raw timing samples](media/windshield-rays/compact-residency.json)

## Articulated driver as a nearby blocker

The production driver's articulated forearms and hands now deform the windshield reflection's blocker geometry. The update reads current bone transforms and authored vertex edits, refits each affected triangle hierarchy, and transfers only the changed texture rows. Rigid vehicles and scenery retain their existing geometry. The reflected raster proxy shares the source skeleton. An attempted shortcut using the arm bounds and pane tangents could not certify that the arms were always invisible. The curved source contains 2,880 triangles. [Measured tangent and arm-pose bounds](media/cabin-light/windshield-driver-clearance.json) � [Geometry survey](../bench/transport/windshield-driver-clearance.ts)

The optical control moved one released hand and forearm into the reflected vehicle's path. The two builds used the same mesh pose, four joint offsets and independent rays through the actual deformed triangles. The old bind-pose blocker leaked vehicle radiance at all 11 registered rays where the hand was in front of a visible donor. The refit blocked all 11 on the first render after each transform. All 2,109 surrounding ray classifications matched the geometric reference. This intentionally displaced hand is a visibility control. It does not measure how often the seated driver occludes outside traffic in an ordinary drive. [Pixel witnesses](media/cabin-light/posed-driver-witnesses.csv) � [Build hashes, poses and 32-frame native timings](media/cabin-light/posed-driver.json)

![Sampled pane, showing the old leaks in red and correctly blocked donor rays in amber](media/cabin-light/posed-driver-rays.png)

With the driver seated, moving a distal joint and the nearby vehicle yielded 1.0 ms median CPU submission with bind-pose geometry and 1.7 ms with posed triangles. The recorded active GPU pass sum was 4.85 ms in each case. No posed rows needed a transfer in those 32 measured seated frames. The forced-blocker run exercises actual displaced geometry. Both builds reserved 100,073,472 bytes in the shared triangle/acceleration texture and 65,536 bytes in the frame table. Those two allocations exclude the CPU pose data, temporary update textures and the other parts of the renderer.

## Reproduce

Build the local inspection fixture, serve its output on loopback and run the registered capture on a native WebGPU adapter. The SHA-256 of the served bundle, resolution and adapter are recorded. The first two experiments used working-tree builds on base revision 8456c33. The final registration and readiness pair used base 39fbd9a with the same candidate bundle 03a5f578. Each receipt records the complete hash. A 32-frame close-view timing sample isolates the reflection passes and CPU submission. The first exact implementation measured 1.60 ms median CPU and 4.46 ms active GPU time. [First implementation raw timing and rig counts](media/windshield-rays/first-traversal-implementation.json) Reordering traversal to return on donor misses measured 1.80 and 4.78 ms in the second session. The final prepared build measured 3.90 ms CPU and 4.85 ms GPU at the same close pose. These measurements isolate the reflection work. [Second implementation raw timing and rig counts](media/windshield-rays/donor-first-traversal.json) The ordinary camera-distance limit is 18 m and fades across the last 2 m.

```sh
node bench/transport/build-automotive-optics.mjs --registered --standalone bench/results/windshield-registration/build
npx vite preview --outDir bench/results/windshield-registration/build --port 5495
node bench/transport/capture-windshield-registered.mjs http://127.0.0.1:5495 bench/results/windshield-registration/native
node bench/transport/capture-windshield-registered.mjs http://127.0.0.1:5495 bench/results/windshield-registration/ready readiness
node bench/transport/capture-windshield-registered.mjs "http://127.0.0.1:5495/?windshieldPreparation=off" bench/results/windshield-registration/demand readiness
python bench/transport/score-windshield-registered.py bench/results/windshield-registration/native docs/media/windshield-rays
```
