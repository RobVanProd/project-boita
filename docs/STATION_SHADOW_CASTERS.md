# Station shadow caster registration

At station pose 113 the moving coupe enters the seven-metre range of the driver cabin's close solar shadow. The shipping visibility method switches the shadow map's automatic update on at that pose. An earlier native station audit requested three vegetation shadow pipelines at exactly the same pose. This gives a specific explanation to test for the three late compilations in the d1c0706 capture. [Native timing and its limits](STATION_FIRST_USE_ATTRIBUTION.md)

| Station pose | Camera to cabin centre | Close-shadow weight | Automatic update |
| ---: | ---: | ---: | --- |
| 0 | 36.8712 m | 0 | Off |
| 112 | 7.1430 m | 0 | Off |
| 113 | 6.9809 m | 0.00955 | On |
| 114 | 6.8288 m | 0.08561 | On |
| 119 | 6.2235 m | 0.38827 | On |

The CPU replay used the production traffic spline and cabin visibility method with the registered 1080p camera. Seven of 120 poses switch the light on. The visibility, vehicle placement, route, layout and replay source files in this checkout match d1c0706. This test measures eligibility to update the map. The native capture still needs to identify the shader that a given mesh used. [Executable replay](../bench/transport/station-cabin-activation.mjs)

| Predicted first requester | Earlier application pose and label | d1c0706 GPU service start pose and label | DXC wall time |
| --- | --- | --- | ---: |
| Sea grape foliage, near street cascade | 1, `_1249` | 1, `_1273` | 24.568 ms |
| Rooted roadside turf, proposed close cabin map | 113, `_1281` | 113, `_1305` | 23.940 ms |
| Coastal live oak foliage, proposed close cabin map | 113, `_1281` | 114, `_1305` | 23.437 ms |
| Coastal live oak wood, proposed close cabin map | 113, `_1280` | 115, `_1304` | 28.163 ms |

The f701906 registered traversal and the 30d509d settled-draw trial both reported these four names in this order after pose zero. The earlier tracer saw a second shadow scene with light ID 7216 for the final three. The frozen f701906 default view recorded zero new shadow pipeline requests after pose zero. Three.js assigns a material ID to the pipeline label. Two rows share a label, so their exact descriptor and individual native shader identity still need a current draw witness. Native compilation may begin several poses after the application request. The ordinary 100 ms interval remains unattributed. [Earlier registered route](media/interactive-performance/f701906/first-use/registered-trace.json.gz) · [Earlier settled trial](media/interactive-performance/f701906/first-use/candidate-trace.json.gz) · [Earlier default camera](media/interactive-performance/f701906/first-use/default-trace.json.gz)

## Result on the production d1c0706 build

All four predictions matched native draw calls. Chrome 158 used the AMD RDNA 3 WebGPU adapter at 1920 × 1080 High. The 120 camera, fleet and detail witnesses matched the original first traversal. The close light's recorded weight matched the CPU replay at all three tabulated poses from 113 onward. [Full registered traversal](media/coastal-d1c0706/station-casters/trace-foreground.json.gz)

| First pose | First caster and physical map | Full descriptor SHA-256 prefix | Encoded draws in 120 poses | Same mesh in the ordinary settled draw |
| ---: | --- | --- | ---: | --- |
| 1 | Sea grape leaves, street cascade 0 | `91d57f9e69ff` | 119 | Street cascades 1 and 2 |
| 113 | Rooted roadside turf, cabin | `dff2585a90c7` | 7 | Street cascades 0, 1 and 2 |
| 113 | Live oak leaves, cabin | `939d96984b98` | 7 | Street cascades 0, 1 and 2 |
| 113 | Live oak wood, cabin | `0ade546c50c8` | 7 | Street cascades 0, 1 and 2 |

There were 357 startup shadow pipeline requests with 339 distinct descriptors. Each of the four later draws used a previously unseen vertex WGSL hash. On every listed settled counterpart, fragment WGSL, resource layout, entry-point options and fixed-function state matched exactly. The vertex source hash differed in all eleven comparisons. Equality of camera and target object references identified the light as 7452 for the street draw and 7464 for the cabin draws. The turf and oak foliage programs shared a material label and had distinct vertex shaders. [Component hashes and native draw evidence](media/coastal-d1c0706/station-casters/caster-findings.json.gz) · [Full startup and replay descriptor inventory](media/coastal-d1c0706/station-casters/caster-programs.json.gz)

The initial diagnostic stored WGSL hashes. A second native capture recovered the complete source for all eleven pairs, again matching all 120 witnesses. The original 100 ms frame and 30 s startup goal still require uninstrumented verification after any candidate.

### Source comparison

All eleven vertex shaders match byte for byte after renaming one generated `NodeBuffer_<number>` identifier and its associated struct. Each pair has exactly 25 renamed occurrences, including its declaration and all uses. The previous-motion matrix keeps its original name. The renamed current matrix transforms the instance's local vertex position and normal. Its uniform is the struct's sole member, at byte offset zero. Group 1 binding 6 holds five four-by-four matrices for sea grape and one for turf and oak foliage. Group 1 binding 5 holds one matrix for oak wood. Each matrix uses 64 bytes. The rename preserves the entry points, camera projection, bindings, interpolation, wind calculations and all instructions. The normalized full pipeline dictionaries match, including layout, fragment program, specialization, vertex buffers and fixed-function state. [Eleven source comparisons](media/coastal-d1c0706/station-casters/source-structure.json) · [Complete captured dictionaries](media/coastal-d1c0706/station-casters/source-caster-programs.json.gz) · [Native traversal](media/coastal-d1c0706/station-casters/source-trace-foreground.json.gz)

Three.js r181.2 generates an unnamed buffer's WGSL identifier from the node's numeric ID in `WGSLNodeBuilder.getUniformFromNode`. Its stock `InstanceNode.setup` creates a buffer for a compact instanced mesh's current matrix array. The numeric suffix explains the four distinct module hashes in this scene.

### Same-device equivalence on the registered station

Two fresh foreground Chrome processes ran the same instrumentation against d1c0706. In the control, the four late requests each produced a fresh native vertex module and render pipeline. In the treatment, each request returned the earlier physical module and pipeline, verified by object identity on the same GPU device. The intervention admitted only the four captured shaders. It required byte-for-byte equality after the single-name substitution, and equality of both shaders and the complete normalized WebGPU pipeline descriptor. The renderer still bound each real shadow camera, target and per-object uniform data. [Control receipts](media/coastal-d1c0706/station-casters/alias-control-caster-findings.json.gz) · [Treated receipts](media/coastal-d1c0706/station-casters/alias-treated-caster-findings.json.gz)

All **120 camera, traffic and detail witnesses** matched. All **181,254 ordinary draws** matched by frame and scope, including 119 sea-grape draws and seven each for turf, oak foliage and oak wood. For the street map the recorder read every 2048 × 2048 depth texel at poses 0, 1, 112, 113, 114 and 119. It also read every texel of the active cabin depth map at poses 113, 114 and 119. All nine SHA-256 digests of the shader-visible depth samples matched, covering **37,748,736 values per arm**. The experiment establishes shadow equivalence at those registered reads. Its GPU readback, per-draw tracing and source hashing preclude a pacing claim. [Control traversal](media/coastal-d1c0706/station-casters/alias-control-trace-foreground.json.gz) · [Treated traversal](media/coastal-d1c0706/station-casters/alias-treated-trace-foreground.json.gz)

Verify this result offline with `node bench/transport/station-shadow-proof.mjs`. For a native repeat, collect the source control below, then run the same driver with `alias-control` and `alias-test`, each followed by the same source SHA, bundle SHA and collection directory. Reuse remains a bench-only experiment. A production implementation would need a uniquely named current instance matrix in each shadow builder with verified binding collision handling, plus ordinary first-traversal timings. [Equivalence guard and native handles](../bench/transport/station-instance-alias.mjs) · [Depth readback](../bench/transport/station-shadow-depth.mjs)

### Actual builder pilot

The pilot stays out of production after both full-tour series missed the warmed pacing gate. The following shadow, station and loading measurements describe the isolated build. [Full-route controls and hold decision](STATION_SHADOW_TOUR_GATE.md)

The clean b8960cf build names the instance-matrix buffer inside the renderer. Its compiled entry was `b56dda425bfb603dbddef944f95e6053f893924a55b5262b32662e7995e667ae`. The observer issued the same nine depth readbacks with shader-module substitution, pipeline substitution and asynchronous replay all absent. All nine digests again matched d1c0706, including all 37,748,736 depth values. All 120 camera, traffic and detail witnesses and all 181,254 ordinary draws matched. [Builder depth hashes](media/coastal-d1c0706/station-casters/builder-b896-caster-findings.json.gz) · [Ordinary draws and witnesses](media/coastal-d1c0706/station-casters/builder-b896-trace-foreground.json.gz)

| Native shadow requests | d1c0706 | b8960cf |
| --- | ---: | ---: |
| Before first interaction | 357 | 107 |
| Distinct full descriptors before first interaction | 339 | 87 |
| During the registered 120 poses | 4 | 0 |

The pilot assigns each anonymous instance matrix a stable name within its vertex builder. Three.js still selects its bindings and buffer values. The registered route eliminated all four first-use shadow requests and preserved the sampled depth maps. Repeat the observer using `builder-depth SOURCE_SHA BUNDLE_SHA` after the URL and output directory. [Tested renderer change](https://github.com/RobVanProd/project-boita/blob/b8960cf8543b3be2235a76d3cd5916a31a4d6e56/src/renderer/shadow-instance-uniforms.ts) · [Builder request inventory](media/coastal-d1c0706/station-casters/builder-b896-caster-programs.json.gz)

### Ordinary foreground station comparison

The clean d1c0706 and b8960cf builds ran in fresh foreground Chrome processes at native 1920 × 1080 High on the RX 7800 XT. Each process recorded one first-playable traversal and three repeats after the full route rendered. All 480 camera, traffic and vehicle detail witnesses matched. Both displayed the same production close pickup panels. These two runs used the pacing recorder with the shader and depth observers absent. The pacing statistics use all 119 intervals of each traversal and the nearest rank for percentile values. [Prior build raw intervals and witness data](media/coastal-d1c0706/station-casters/program-control-pace.json.gz) · [Stable-name build raw intervals and witness data](media/coastal-d1c0706/station-casters/program-stable-pace.json.gz)

| Traversal | Prior fps | Stable-name fps | Prior p95 / p99 / max, ms | Stable-name p95 / p99 / max, ms |
| --- | ---: | ---: | ---: | ---: |
| First controllable | 26.94 | 26.74 | 50.1 / 67.1 / 83.4 | 50.1 / 66.6 / 66.7 |
| Warm 1 | 28.91 | 28.67 | 50.0 / 50.0 / 50.1 | 50.0 / 50.0 / 50.1 |
| Warm 2 | 29.14 | 28.91 | 50.1 / 50.1 / 50.2 | 50.0 / 50.0 / 50.1 |
| Warm 3 | 26.35 | 29.02 | 50.1 / 50.1 / 66.9 | 50.0 / 50.1 / 50.1 |

In this pair, navigation to station interactivity went from 44.797 to 39.113 s. The validated first draw went from 28.649 to 24.055 s, with the settled draw falling from 2.272 to 1.064 s. The 16.7 ms median idle callback period was the same in both processes. The station still exceeds its first-playable percentile limits and the warm frame-time limit. This pair gives one observation of the peak and loading improvement. The earlier 100 ms ordinary peak was absent from both runs. In the three warmed traversals of the new build, CPU update plus submission was 38.9–39.1 ms at p95. Restricting the calculation to poses before the cabin shadow activates gives the same range.

For the pacing comparison use the recorder from source d1c0706 in a clean checkout with its dependencies, passing each local production URL and a fresh results directory followed by `pace foreground first-playable`. Pin the compiled bytes for both runs using the digests in the archived witness data. [Pacing recorder](https://github.com/RobVanProd/project-boita/blob/d1c0706a343cef6be82ef2d7657b63ebb564c213/bench/transport/submission-study.mjs)

### Matched harbor loading

Both compiled builds ran the ordinary V3 sunset opening in foreground Chrome 158, High WebGPU at 1920 × 1080 on the RX 7800 XT. In each block each build used a new profile for cold, then relaunched Chrome with that profile for warm. The stable-name build went first in block two. The prior build went first in blocks one and three. OS file caches and driver caches persisted. The recorder verifies the exact bundle, foreground state, ten City vehicles, 14 launch meshes in the first draw, three GPU completion signals and 24 valid initial frames on each opening. Cold transfers were 149,898,311 and 149,898,492 bytes by build. Every warm load transferred 16,461 bytes. [Trial checklist, stage timings and SHA-256s](media/coastal-d1c0706/station-casters/loading-matched.json)

| Opening | Prior readiness, all three, s | Stable-name readiness, all three, s | Median before to after | Budget result after change |
| --- | --- | --- | --- | --- |
| Cold | 50.992 / 49.876 / 48.385 | 40.731 / 41.500 / 39.886 | 49.876 to 40.731 s | Pass, at most 45 s |
| Warm | 37.114 / 36.648 / 37.552 | 32.147 / 31.726 / 31.458 | 37.114 to 31.726 s | Fail, 1.726 s above 30 s |

The validated first-draw median fell from 31.673 to 22.654 s cold and 25.957 to 21.376 s warm. The settled draw fell from 1.319 to 0.741 s cold and 1.313 to 0.756 s warm. The archive records each resource transfer and each GPU completion signal. The cold improvement passes the scoped loading check. Warm loading remains open.

| Block | Prior build receipts | Stable-name build receipts |
| --- | --- | --- |
| 1 | [Cold](media/coastal-d1c0706/station-casters/loading-control-cold-1.json.gz) · [Warm](media/coastal-d1c0706/station-casters/loading-control-warm-1.json.gz) | [Cold](media/coastal-d1c0706/station-casters/loading-stable-cold-1.json.gz) · [Warm](media/coastal-d1c0706/station-casters/loading-stable-warm-1.json.gz) |
| 2 | [Cold](media/coastal-d1c0706/station-casters/loading-control-cold-2.json.gz) · [Warm](media/coastal-d1c0706/station-casters/loading-control-warm-2.json.gz) | [Cold](media/coastal-d1c0706/station-casters/loading-stable-cold-2.json.gz) · [Warm](media/coastal-d1c0706/station-casters/loading-stable-warm-2.json.gz) |
| 3 | [Cold](media/coastal-d1c0706/station-casters/loading-control-cold-3.json.gz) · [Warm](media/coastal-d1c0706/station-casters/loading-control-warm-3.json.gz) | [Cold](media/coastal-d1c0706/station-casters/loading-stable-cold-3.json.gz) · [Warm](media/coastal-d1c0706/station-casters/loading-stable-warm-3.json.gz) |

To repeat, extract the archived recorder inside the repository. Use one persistent results directory per build. Pass the local build URL, its directory, its entry SHA-256 and the block number to the recorder. Across arms follow the block order in the summary. [Exact navigation recorder](media/interactive-performance/a19b48d/settled-draw/default-navigation/navigation-readiness.mjs.gz)

## Registered native test

Run the following commands from the checkout. The final command requires the private fleet installed in the pinned clean d1c0706 preview, hardware Chrome and an exclusive foreground GPU slot. It creates a diagnostic capture and no acceptance timing.

```sh
node --test bench/transport/station-caster-programs.test.mjs
node --import tsx bench/transport/station-cabin-activation.mjs
node bench/transport/station-caster-trial.mjs http://127.0.0.1:5211 bench/results/station-caster-programs
```

The runner reads the existing registered recorder from Git blob `4b497d5b223f66277239bbb50503422982f159c7` into its own ignored directory. It requires the original production source and bundle digest and checks all 120 camera, fleet and detail witnesses against the original first traversal. It identifies registered shadow passes by equality of both the depth target and the light's camera. It records actual encoded draw calls, the original material and geometry, and the full pipeline descriptor hash. The hash covers vertex and fragment WGSL, layout, stage options and fixed-function state. Startup GPU bindings are visible from navigation. The renderer supplies authored mesh identity immediately after its first draw, in time for the ordinary settled draw. Object and light IDs identify objects within one process. Cross-launch comparison uses shader hashes and authored geometry names. [Recorder](../bench/transport/station-caster-programs.mjs) · [Driver](../bench/transport/station-caster-trial.mjs)

Inspect every late request in `caster-findings.json`, including unexpected casters and unmatched lights. Accept the proposed association only when the four actual draw witnesses agree with the mesh and pass named above. Use `earlierIdenticalDraws` to check whether any of the complete descriptors already issued a draw before control. `settledStatesOfCaster` lists the earlier passes and differing descriptor components for that same live object.

If an exact descriptor was already used, investigate duplicate pipeline creation or deferred native compilation first. If the near street cascade already draws the exact sea-grape state on another handle, that existing draw provides a candidate for handle reuse. If the three late descriptors belong to the newly active cabin map and have no startup witness, test replaying just those registered descriptors asynchronously during existing windshield preparation. That experiment must verify that actual road draws use the same four descriptor fingerprints and quantify any native compilation that still occurs on demand. It needs a separate uninstrumented cold/warm first traversal, unchanged camera and fleet hashes, and incremental startup timing. The ordinary lighting gate, camera, steady-state draw count and ready signal stay part of the control. No runtime intervention has been tested in this registration.

## Vertex-source and asynchronous compile trial

Use one clean production build for both instrumented arms and supply its source and bundle SHA. The first arm captures the four new dictionaries and their same-mesh settled counterparts. The Python comparison rechecks the native vertex hashes, writes eleven exact unified WGSL diffs for the registered d1c scope, and reports whether any pair differs solely in whitespace, comments or consistently renumbered Three.js temporary and node symbols. Review any remaining source differences directly. Generated source and replay dictionaries belong in the private results directory.

```sh
node bench/transport/station-caster-trial.mjs URL CONTROL sources SOURCE_SHA BUNDLE_SHA
python bench/transport/station-shadow-source.py CONTROL
node bench/transport/station-caster-trial.mjs URL EXPERIMENT replay SOURCE_SHA BUNDLE_SHA CONTROL
```

The experimental arm reconstructs exactly four complete WebGPU dictionaries. It verifies the physical map, first draw, pose, five descriptor components and bundle identity before launching Chrome. The four asynchronous requests start on the application's device at the existing first animation-frame yield in windshield geometry preparation. The ordinary renderer still creates and draws its own handles, allowing the native backend to reuse prior compilation. Compare the actual normal draw counts and demand timestamps to the source-capture arm. Compare native compiler spans in a separate diagnostic if those measurements change. WebGPU exposes no native shader-cache hit from a successful asynchronous call alone. Final acceptance still requires a separate ordinary performance run.
