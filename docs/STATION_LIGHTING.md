# Station lighting and reflection validation

The integrated release passed all 48 native camera and weather checks. The street comparison, focused station timings and 35–55 second tour measurement are available in the [release evidence](STREET_LIGHTING_RELEASE.md).

The rebuilt roadside oak, verge, wet-soil response and windshield Fresnel calculation are the visual baseline for this pass. The experiments below isolate what the lighting bake sees, what the glass reflects and when previously unseen meshes reach the GPU.

## Production lighting inputs

The baker collects the textures requested while constructing the static scene, decodes them before measuring the materials and rejects missing images. Its provenance includes file digests, geometry inputs, material data and the measured oak atlas coverage. The oak contributes 31,112 wood triangles and 10,720 spray triangles. The cutout atlas passes 16.84% of texels at the material’s alpha-test threshold of 0.28. The field still represents foliage with a statistical coverage and mean colour. [Production bake provenance](../public/assets/lighting/provenance.json)

### Released oak against Cycles

Across common bark pixels, BIOTA's linear luminance was 45.9% lower in backlit noon, 30.2% lower in front-lit noon and 34.8% lower under overcast skies. The applied sky contribution reached 55–66% of Cycles and the diffuse bounce reached 48–51%. Bark albedo agreed within 1.6%. The production field and these matched, isolated fields are separate bakes. The isolated controls retain the full tree, identical ground, camera and sky. Runtime and Cycles also differ in leaf coverage. [Registered views, component images and source data](RELEASED_OAK_LIGHT.md)

![Released roadside oak in BIOTA and Blender Cycles under three registered lights](media/released-oak/released-oak-comparison.jpg)

## Static reflection membership

The roadside probe uses a 105 m capture radius. Each instance now enters the probe according to its transformed geometry bounds. Selected instances with shared geometry and material are sorted by transform and tint, then submitted in a compact buffer shared by the lit and silhouette captures. The ordinary renderer can partition individual trees independently for camera and shadow culling.

The controlled study keeps the oak, private fleet, baked lighting, wind uniforms, station replay and browser presentation settings from revision `92fc313`. Only tree-cell width and donor selection change. The probe check hashes the actual geometry attributes and indices, basic surface properties, world transforms and per-instance colour. It also hashes the two native filtered textures so that changes in angular coverage or radiance are visible in the result.

| Native probe result | Previous 128 m | Previous 256 m | Corrected 128 m | Corrected 256 m |
| --- | ---: | ---: | ---: | ---: |
| Physical placements submitted | 5,029 | 4,967 | 3,843 | 3,843 |
| Capture draws per scene | 170 | 143 | 129 | 129 |

With the old selection, cell width changed 3,910 radiance texels and 2,754 coverage texels in the 336 × 256 filtered texture. With placement-based selection both widths produced byte-identical radiance and coverage, as well as identical placement digests. The yellow marks show every changed radiance texel, including differences too small to see in a normally displayed probe. [Native readback and inventory](media/reflection-cells/probes.json)

![Two cell widths compared using batch bounds and physical placement bounds](media/reflection-cells/reflection-probes.jpg)

Across four converged street frames at 1920 × 1080, six pixels differed by more than two 8-bit channel levels. Only one differed by more than eight. The stationary probe textures were byte-identical. Other passes, including camera and shadow draws, can still change draw order when tree groups change. [Registered street frames](media/reflection-cells/station-cell-width.jpg) · [Image differences and timing](media/reflection-cells/cell-trials.json)

| Warm wet station on the RX 7800 XT | 128 m tree cells | 256 m tree cells |
| --- | ---: | ---: |
| First pair, wide measured first | 31.64 fps | 32.60 fps |
| Second pair, narrow measured first | 30.86 fps | 33.26 fps |

Each cell contains three whole-route warmed traversals. The empty-page callback interval was 16.7 ms in all four Chrome processes. The first traversal is preserved separately in the receipt. These builds use the frozen input lighting and demand-created launch from `92fc313` to isolate the partition change. The released renderer uses 256 m cells on the strength of both comparisons. Near-ground grass keeps its separate culling partition. Rebaking the final 256 m production scene changed the enumerated geometry/material fingerprints. All 7,335,674 decoded lighting bytes matched the corrected 128 m production bake, and the compressed field hash was identical. [Per-frame intervals and CPU submission](media/reflection-cells/cell-timings.csv)

## Reproducing the cell-width experiment

Use a checkout with the locally incorporated City fleet and the close-detail pickup. Use the two commands below with each donor implementation. For the historical pair, copy the build harness and its neighbouring `tree-partition.mjs` helper into a detached checkout of `92fc313`. For the isolated revised pair, additionally copy the new donor helper and static capture constructor from this pass. Leave the other scene and lighting sources at the reviewed revision.

```sh
node bench/transport/build-reflection-cells.mjs 128 bench/results/cell-builds/narrow
node bench/transport/build-reflection-cells.mjs 256 bench/results/cell-builds/wide
npx vite preview --outDir bench/results/cell-builds/narrow --port 5513
```

Serve the wide build on another port. Run a probe readback for each preview. For the revised pair, capture the narrow and wide frames with `stills`. In four independent browser processes run `ordinary` in wide, narrow, narrow, wide order. Both measurements have three warmed traversals per process after the first traversal.

```sh
node bench/transport/reflection-cells.mjs http://127.0.0.1:5513 bench/results/reflection-cells/stable-128
node bench/transport/submission-study.mjs http://127.0.0.1:5513 bench/results/reflection-cells/stable-128-a pace headless stills
python bench/transport/score-reflection-cells.py bench/results/reflection-cells docs/media/reflection-cells
```

The scorer expects the four probe directories `old-128`, `old-256`, `stable-128`, `stable-256` plus two frame directories `stable-128-a`, `stable-256-a` and four timing directories `stable-256-b`, `stable-128-b`, `stable-128-c`, `stable-256-c`. The frame-capture processes were excluded from throughput scoring because CPU work overlapped the first. It verifies camera, simulation and fleet-detail witnesses and compares four settled 1080p frames.

## Nearby windshield content

The opt-in hero windshield captures nearby moving vehicles using their current transforms and opaque scene depth. The corrected angular glass response remains in production. At a displacement of +2.25 m, the entire test pickup was outside the main frustum. Its reflection registered on 47 of 74 independently traced pickup rays. With the pickup centred, an opaque blocker reduced detected samples from 87 to four. Across three pickup poses, the outer bands registered 62 of 144 true hits. The additional 256² capture took a median 3.15 ms CPU submission and 0.98 ms active GPU in the 1280 × 720 test. The prototype stays opt-in while the edges underrepresent the reflected object. [Fixed-camera comparison, first-frame sweep and diagnostics](WINDSHIELD_NEAR_FIELD.md)

![Static and near-field windshield reflections at three pickup offsets and behind a blocker](media/station/windshield-near.jpg)

## First traversal

The production renderer prepares the coastal launch in its existing validated startup draw and restores culling before interaction. Two independent focused A/B pairs include the complete local fleet and repeated traversals. The report distinguishes the cost of a separate preparation draw from the variable end-to-end cost of preparing the launch inside the compulsory first draw. [First-traversal comparison and raw intervals](LAUNCH_READINESS.md)
