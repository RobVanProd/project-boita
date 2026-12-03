# Steady station submission

The proposed test asks whether the three street shadows can retain individual draw commands while preserving the renderer's current camera-specific visibility, ordering and dynamic uniforms. On the b8960cf control, the complete ordered draw lists changed at every adjacent pair of poses 2–111. Yet all **65,692** street-shadow source meshes and draw ranges submitted on moving poses 45–111 had already appeared during stationary poses 0–44. Resource identity and timing determine whether this can help the roughly 6 ms recurring CPU deficit at the station. [Read-only builder trace](media/coastal-d1c0706/station-casters/builder-b896-trace-foreground.json.gz) · [Existing pacing measurements](COASTAL_RELEASE_PACING.md)

| Street shadow | Draws on poses 45–111 | Opening mesh/range matches | Measured object callbacks on poses 2–111 |
| --- | ---: | ---: | ---: |
| Near | 18,591 | 18,591 | 4.02 ms/frame |
| Middle | 22,847 | 22,847 | 4.00 ms/frame |
| Far | 24,254 | 24,254 | 4.43 ms/frame |

These CPU figures include the original draw instrumentation. Over poses 2–111 both d1c0706 and b8960cf issued 1,508.02 ordinary draws and 3,169.35 uniform writes per frame, transferring 949,270 uniform bytes. The City fleet alone contributed 209 main draws and 879.19 main uniform writes per frame. An earlier heavy-route CPU profile sampled only 1.60 ms/frame of inclusive backend draw time inside shadows. Reusing native command encoding alone could cover only part of the deficit on that earlier route. A larger gain requires avoiding enough repeated renderer lookup, geometry validation and pipeline preparation as well. The ordinary per-caster node, motion and binding updates still run whenever their inputs change. [Earlier CPU samples](media/interactive-performance/b85f13d/ground/fixed-ground-cpu-profile.json.gz)

Increasing vegetation cell width previously changed reflected pixels. Parked-wheel merging gave no repeatable pacing gain. The 14.41 MB articulated fleet depth table did little beyond the existing building, foliage and wet-mirror improvements. Actual wet-mirror command bundles did improve submission on the earlier heavy route. Source membership in a shadow pass cannot establish that opaque render attachments, vertex/index or uniform bindings stayed the same. [Parked wheels](STATION_PROFILE.md) · [Earlier ablations and reflection holdouts](INTERACTIVE_PERFORMANCE.md#heavy-route-submission-study)

## Read-only native registration

The workstation's ordinary `:5214` entry `/assets/index-m7CaU1CN.js` was verified over HTTP before either observer launched. It contains 1,786,918 bytes and has SHA-256 `b56dda425bfb603dbddef944f95e6053f893924a55b5262b32662e7995e667ae`. Its last native runtime identity was clean source `b8960cf8543b3be2235a76d3cd5916a31a4d6e56`. At registration, main `d07f8dfbfc35d2d881692d65b80ae5123e3d7513` had the identical production source tree `4b7ae90af4caebed7d32b7132d10f9b908214527`, public tree `35adfc4a1c6b10ec4aeff3f84a014f6403b623f4`, HTML, package manifest, lockfile and Vite configuration.

The archived 120-pose control contains 33,314 near, 40,920 middle and 43,422 far street-shadow draws, plus 763 cabin-shadow draws. These are 118,419 shadow draws out of 181,254 ordinary draws. The identity arm must match all 120 per-light counts, including cabin activation. Only the 65,692 street-shadow draws in moving poses 45–111 enter the reuse calculation. The CPU arm measures the same 67 poses independently.

Use a private clean 1080p High build with the installed fleet and two fresh foreground sessions. Run one browser at a time. Both arms replay the same 120 ordinary camera/traffic poses and check their archived witnesses. They perform no shader substitution or prewarming.

```sh
python bench/transport/station-shadow-prereg.py
node --test bench/transport/station-shadow-work.test.mjs
node bench/transport/station-shadow-work-trial.mjs URL IDENTITY_OUTPUT identity SOURCE_SHA BUNDLE_SHA
node bench/transport/station-shadow-work-trial.mjs URL STAGES_OUTPUT stages SOURCE_SHA BUNDLE_SHA
node bench/transport/station-shadow-cost.mjs IDENTITY_OUTPUT STAGES_OUTPUT
```

The identity arm reconstructs actual WebGPU encoder state at each direct draw in the ordinary street and cabin shadow passes. It checks authored mesh and geometry, draw arguments, native pipeline, material and side, bound index and vertex buffer ranges, immutable bind groups and dynamic offsets, bound attachment subresources, viewport, scissor, blend constant and stencil reference. An indirect draw or active occlusion query is ineligible. State left in unused slots is retained conservatively. It requires an exact count match for each registered light and pose. Opening-state hits use poses 0–44 as the fixed reference and 45–111 as the moving holdout.

The separate CPU arm times per-object lookup, node refresh, geometry, binding and pipeline updates, backend draw and the surrounding renderer scope without observing native draw commands. The join verifies matching source, bundle, cameras and mesh metadata. It reports per-stage exclusive times on objects whose entire moving sequence had an exact opening match, plus an estimate weighted by each object's hit fraction. These are instrumented CPU attribution boundaries. A candidate must continue every dynamic uniform and motion update, and revalidate input geometry, binding, pipeline and draw ranges before considering cached work. The globally sorted current order must be preserved, including moves between casters. Any measured gain then needs the ordinary first-playable recorder and full shadow, velocity and beauty holdouts.

At 980.7 street-shadow draws/frame on poses 2–111, a complete 6 ms reduction would require saving about 6.1 microseconds per draw if all qualify. The measured eligible population may be smaller. If CPU attribution leaves less headroom, use a second targeted census of small render-uniform writes. An older 16-frame heavy-route recording observed 548 byte-identical render-group writes/frame at identical destinations. The byte total and 16-byte alignment imply at least 411 were at most 128 bytes. The new station records contain counts and bytes, so the same opportunities need remeasurement on this route. A private-UBO compare would require the exact native allocation, entire byte range and exclusive writer, and comparison overhead must be included in a pacing A/B. [Older uniform byte census](media/interactive-performance/b85f13d/ground/uniform-writes.json)

## Two-page native result

Two fresh native b8960cf sessions matched the 120 pose witnesses and all 118,419 reference shadow draws. The 65,692 pre-cabin moving draws all matched an opening geometry/range, material and native pipeline. **55,540 (84.55%)** also matched every buffer, offset, bind group and dynamic pass setting. Near, middle and far cascades contributed 15,227, 19,453 and 20,860 complete matches. The other 10,152 draws first diverged at the vertex/index binding check. This recorder retained stale slots conservatively. It did not save the pipeline's declared vertex layouts, so those misses cannot be attributed to active or inactive slots from this capture. The separate `identity-active-slots` mode registers every declared non-null vertex layout directly from the native pipeline descriptor. Its additional column ignores only null or out-of-layout vertex slots and preserves index and bind-group state. [Native command identities](media/coastal-d1c0706/station-shadow-work/identity-trace-foreground.json.gz) · [Per-light guard results](media/coastal-d1c0706/station-shadow-work/identity-shadow-work.json.gz)

| CPU stage, all three street shadows | All moving casters | Mean weighted by each caster's exact hit fraction |
| --- | ---: | ---: |
| Native backend draw path | 2.62 ms | 2.21 ms |
| Renderer object lookup | 1.23 ms | 1.02 ms |
| Geometry update | 1.65 ms | 1.45 ms |
| Pipeline update | 0.89 ms | 0.74 ms |
| Binding and uniform update | 3.71 ms | 3.18 ms |
| Per-render node update | 1.31 ms | 1.14 ms |

The two arms agreed on renderer-callback counts at every light and pose. Some two-sided glass and lens meshes issued two draws inside one callback. The join checks per-object backend draw counts separately and matches all 354 scene meshes, named parents and geometry-sharing relationships across the two browser processes. Exclusive object timings include wrapper overhead. The hit-weighted column allocates each object's cost according to its hit fraction. It does not measure the cost saved by an implementation. Binding and node updates must continue on every required draw. [CPU stages](media/coastal-d1c0706/station-shadow-work/stages-trace-foreground.json.gz) · [Joined timings](media/coastal-d1c0706/station-shadow-work/joined.json)

### First isolated pilot

Use a Vite-only build switch at the pinned WebGPU shadow backend. Start with native command encoding for the three street cascades and keep the existing culling, sort, renderer object callbacks, geometry checks, material changes and all uniform writes. Record direct, eligible single-caster commands once with their original pipeline, resource bindings, buffer ranges and draw arguments. When the current effective state matches, build a list of retained records in the exact encounter order. Flush it before a miss or dynamic pass-state change and at pass end. After executing bundles, restore the current pipeline, index and vertex buffers and bind groups before the next direct draw; `executeBundles` resets those encoder bindings. The original path handles every miss and the cabin independently. In the recorded holdout, 54,061 exact hits lay in uninterrupted spans of at least four. Recording every possible permutation of an entire cascade would miss every adjacent frame.

The first pilot can address at most part of the measured 2.21 ms of hit-weighted backend work. Even if verified geometry and pipeline preparation and object lookup were later avoided, their combined measured envelope with encoding is **5.42 ms/frame** before guard, bundle and refresh costs. This is insufficient evidence for a 6 ms pacing gain. Compare ordinary first and warmed traversals before extending the experiment. Require original draw order, native uniform write counts and bytes per frame, 120 camera/fleet witnesses, all nine full shadow depth digests, and motion and beauty holdouts. Retire the command-only approach if it fails ordinary pacing; test the small uniform-write census separately rather than assigning unmeasured savings to it.
