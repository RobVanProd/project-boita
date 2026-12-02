# Nearby traffic in the hero windshield

The production Car Concept windshield can reflect the moving City Sample pickup outside the main camera’s view. The experiment tracks the truck well through the middle of the pane. It misses more than half of the truck intersections in the outer sample bands. This first prototype used filtered scenery and sky as its ordinary street control. Set `windshieldReflections=near` on a WebGPU street URL to run the prototype.

![Same registered windshield with static scenery and with nearby traffic at three pickup positions, followed by a blocker](media/station/windshield-near.jpg)

The subsequent curved-pane experiment covers both center and edge samples across six camera rigs. [Registered comparison](WINDSHIELD_RAY_VISIBILITY.md)

## What the comparison measures

Each row uses the same 1280 × 720 camera, noon illumination, exposure, cabin, weather and original windshield material. The left column samples the existing environment. The right column adds the near capture. Both beauty images settle for 12 display renders. The pickup is raised 1.45 m in the optical test rig to register its side with the reflected rays. The ordinary traffic placement is untouched. The sheet crops both columns identically. Some of the geometrical pane falls below the frame.

For each pickup position, 193 primary rays hit visible windshield triangles. The reference follows each reflected ray from its actual intersection, using the interpolated normal. It tests the opaque pickup, hero body and test blocker. The native readback measures the difference when the pickup in the capture alone changes from black to white. A mean scene-linear RGB change above 0.012 counts as detected. This is a test of the incident-light source. The colorless glass uses its ordinary parallel-sheet Fresnel weighting, and the cabin stays visible through it.

| Lateral pickup offset | Rays reaching pickup | True detections | False detections | Ray reference centroid | Detected centroid |
| --- | ---: | ---: | ---: | ---: | ---: |
| −2.25 m | 86 | 58 | 3 | 828 px | 810 px |
| 0 m | 131 | 82 | 5 | 662 px | 678 px |
| +2.25 m, whole pickup bounding box outside main frustum | 74 | 47 | 3 | 468 px | 489 px |
| 0 m, opaque blocker at 1.8 m | 15 | 3 | 1 | 752 px | 850 px |

Across the three unblocked poses the interior sample band detects 125 of 147 ray-confirmed hits (85%). The outer sample bands detect 62 of 144 (43%). Static world geometry can block in the capture. The CPU reference includes the hero and controlled blocker but omits the general static scenery. Coverage around an occluding silhouette and the color of the entire pane both require visual inspection.

## Why the edge misses persist

At the centered pickup pose, a second native readback records the depth and donor tag sampled from the actual auxiliary render target. Replaying the production lookup in CPU code agrees with the measured native pane classification at 185/193 points, including 94/100 in the outer bands. The CPU replay uses a binary donor decision, while the measured native pane also weights coverage, Fresnel and filtering.

Of the 36 edge reference hits missing from the pane, 35 stop at a static-tagged depth in the replay. A finer march using up to 40 steps and eight bisections reaches that static depth in the same 35 cases. Projecting the independent ray’s actual pickup intersection into the capture gives more detail. At 19 of the missing positions the capture contains a static blocker. At 16 it stores pickup depth within 15 cm of the reference intersection, but the ray lookup did not recover that contribution. The one remaining projection lands on a different pickup surface. The static tag combines hero and scenery occluders. This evidence localizes the undercoverage to first-surface visibility and lookup on this registered pose; it does not identify which asset caused every discrepancy. [Per-ray coordinates, native depth and independent march classifications](media/station/windshield-depth.json)

## Motion and cost

Two matched seven-step sweeps moved the pickup from −2.25 m to +2.25 m in increments of 0.75 m. Each sample reads the first unjittered production-material render after the new transform. The black and white donor paths isolate its current return. The observed centroids progressed through **810, 734, 700, 678, 661, 572 and 489 px**. At the three shared poses the first-render results agree with the settled source measurements. Display-side temporal resolve can have its own history. This experiment measures when the source picks up a transform.

On the native AMD RDNA 3 adapter, the single 256² donor pass took **3.15 ms median CPU submission and 0.98 ms median GPU execution** over 32 moving captures. Four consecutive 24-frame blocks of full-pipeline CPU submission had medians of 12.60 ms off, 14.50 ms on, 14.90 ms on and 11.60 ms off. The camera and offline test placement favor a clearly visible pane. These timings apply to that active view. [Raw counts, transforms, first-render motion, frame times and bundle hash](media/station/windshield-near.json)

## How the capture works

The pass reflects the camera across the area-weighted windshield plane and clips geometry behind that plane. Current vehicle transforms and detail meshes supply nearby opaque radiance. Terrain, buildings, vegetation and the hero’s own opaque geometry can block a donor. Empty and blocked texels retain the filtered static environment. A tagged depth attachment supports lookup from the actual curved surface. Each fragment marches its interpolated reflection direction, refines the depth crossing and replaces the corresponding portion of its static specular return. The pass leaves the diffuse environment and both glass interfaces’ reflection calculation in place. [Implementation](../src/atmosphere/windshield-reflections.ts)

The source is bounded to 14 m of reflected travel. It fades out between 16 and 18 m of viewing distance, skips culled panes and checks for nearby donor vehicles before submitting. A single sampled depth layer cannot represent all surfaces visible from every point on a curved pane. Fine plant motion and transparent blockers are outside this prototype. The center and edge measurements above are the reason it remains opt-in.

## Reproduce

Build the native optical fixture into its own directory and serve that directory locally.

```powershell
$out = 'bench/results/windshield-near'
node bench/transport/build-automotive-optics.mjs --windshield --standalone "$out/build"
node node_modules/vite/bin/vite.js preview --outDir "$out/build" --host 127.0.0.1 --port 5486 --strictPort
```

In a second terminal, capture the registered controls and generate the comparison.

```powershell
$out = 'bench/results/windshield-near'
node bench/transport/capture-windshield.mjs http://127.0.0.1:5486/index.html "$out/data"
node bench/transport/capture-windshield.mjs http://127.0.0.1:5486/index.html "$out/data" depth
python bench/transport/score-windshield.py "$out/data" "$out/review"
```
