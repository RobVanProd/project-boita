# First-use ground pipelines on the coastal opening

All 14 launch parts kept their bounding spheres completely inside the normal V3 camera frustum at time 42. The closest sphere, the painted hull, cleared its nearest frustum plane by 4.389 m. The CPU check used the actual fitted head, launch geometry, weather-driven vessel pose and registered 1080p WebGPU projection. Disabling the launch visibility override could save no primary-camera object submissions at this opening. Shadows use other cameras, and this check covers one registered pose. In each native launch, 30 repeated WebGPU requests across 16 exact descriptors generated zero D3D12 shader compilation time. [Mesh-by-mesh frustum check](media/startup-beauty/f54c17e-cache/launch-frustum.json)

The earlier `c404f3f` direct-draw capture recorded 65 named shader families bound to the scene's four color attachments. The same family names accounted for 98 requests, 97 distinct descriptors and 14.473 s / 14.697 s of DXC in the two `f54c17e` first-beauty traces. Shadow-labelled parents accounted for another 4.396 s / 4.511 s. Labels tie these earlier bindings to material families. They cannot establish which exact `f54c17e` descriptor each draw consumed or how many pixels survived depth testing. [Pass census and both compiler receipts](media/startup-beauty/f54c17e-cache/reachability.json)

The ground material offers a small controlled trial. Its two `f54c17e` descriptors had identical layouts, specialization dictionaries and fixed states, with distinct vertex and fragment WGSL. Both stages in both descriptors fell back to DXC on both launches, consuming 1.202 s / 1.158 s in total. The earlier ordinary scene pass bound this family 18 times. Even full overlap of this measured compiler work would cover only part of the observed warm-start deficit.

Dawn prefixes its device cache key with a version and a hash incorporating adapter identity, features, toggles and cache configuration. Its D3D12 shader request then incorporates the module hash, entry point, stage, specialization overrides, binding remapping, shader model, DXC profile and flags, and relevant limits and compiler workarounds. The graphics-pipeline state cache separately includes the native descriptor and root signature. Matching application fingerprints make a controlled input possible. Only the native hit and fallback events establish cache behavior. [Device key](https://github.com/google/dawn/blob/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/Device.cpp#L387-L393) · [Request serialization](https://github.com/google/dawn/blob/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/CacheRequest.h#L94-L105) · [D3D12 shader parameters](https://github.com/google/dawn/blob/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/d3d12/ShaderModuleD3D12.cpp#L289-L386) · [Graphics-pipeline cache](https://github.com/google/dawn/blob/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/d3d12/RenderPipelineD3D12.cpp#L473-L508)

The bench-only `terrain-prewarm` mode collects the current build's exact ground WGSL, entry points, bindings and render state on one warmed opening. The following fresh Chrome process requests just those pipelines asynchronously as soon as the app obtains its GPU device. All ordinary first and settled draws still run and use the application's normal handles. Both arms record direct draw calls by full descriptor hash and color attachments. The records exclude draws inside render bundles. Recipes stay in process memory within the study. The revised ground release requires its own recordings.

Reject this scheduling experiment if the replay fails, finishes after the ordinary ground request, changes the ordinary descriptors or direct draws, or leaves the measured compilation on the first-beauty critical path. Assess whole-navigation DXC, first-beauty duration and actual foreground readiness separately. The two instrumented warm openings cannot qualify the production startup gate. [Earlier browser cache experiments](STARTUP_BEAUTY.md)

The terrain report tests each descriptor for ordinary indexed or non-indexed draws to the four scene attachments and compares the full ordinary pipeline multiset across arms. It checks whether each of the same-label, native pipeline requests reached DXC during the first beauty. It also reports compiler time from navigation to visible readiness, before the first beauty and during its validation. Cross-thread wall-clock coverage uses the union of compiler intervals. The summed durations show work that can overlap. Checking both lets a successful early compilation be distinguished from a reduction in the player's wait.

```powershell
node --import tsx bench/transport/startup-beauty/launch-frustum.mjs
python bench/transport/startup-beauty/reachability.py
node --test bench/transport/startup-beauty/cache-identity.test.mjs
node bench/transport/startup-beauty/run.mjs http://127.0.0.1:5210 bench/results/ground-first-use 0d99ec38b531a0935c13b11862c1ed78b5e0865bd1bf1c947714b7f841382459 e7fbdc8cc5f1159204096202d1fe4ea024dc9eb8 plain-first terrain-prewarm
python bench/transport/startup-beauty/cache-pair.py bench/results/ground-first-use
python bench/transport/startup-beauty/terrain-report.py bench/results/ground-first-use
```

## Measured trial on the revised workshop ground

The unchanged V3 sunset opening on `e7fbdc8` used native AMD RDNA 3, Chrome 158.0.8127.89, WebGPU High at 1920×1080 and ten installed City vehicles. The entry SHA-256 was `0d99ec38b531a0935c13b11862c1ed78b5e0865bd1bf1c947714b7f841382459`. An ordinary fresh fill took 46.113 s. Two subsequent Chrome processes used that same populated profile. The control ran first. Each warm opening transferred 16,461 network bytes. [Navigation and cache receipts](media/startup-beauty/e7fbdc8-terrain/navigation.json)

| Opening measurement | Warm control | Early ground compilation |
|---|---:|---:|
| Visible and controllable | 37.282 s | 36.662 s |
| Start of first beauty | 9.815 s | 9.696 s |
| Validated first beauty | 26.247 s | 25.739 s |
| First beauty queue-fence wait | 17.314 s | 16.565 s |
| DXC in the ordinary ground requests | 1.147 s | 0.000 s |
| All first-beauty DXC, elapsed union | 22.056 s | 21.867 s |
| All DXC before readiness, elapsed union | 22.987 s | 23.611 s |
| All DXC before readiness, summed across threads | 22.987 s | 24.274 s |

The two normal ground descriptors drew 40 and 1 times respectively to the output, normal, velocity and transport attachments in both arms. The 515 shader module hashes and all 455 normal pipeline requests across 425 distinct descriptors matched. Each arm validated the same 14 launch meshes and three settled gull meshes. The early hook created two pipelines and issued no draw commands. Its native worker traces included two DXC invocations per pipeline. The subsequent ordinary ground requests in the candidate arm had no native shader-stage work. [Exact draw counts, native compilation and stage timing](media/startup-beauty/e7fbdc8-terrain/terrain-report.json)

Two GPU-service CPU workers handled those early compilations. Their combined DXC time was 1.475 s across 0.813 s of wall time. Both asynchronous requests resolved 1.403 s after navigation, 9.164 s before the ordinary ground request. This demonstrates compiler overlap and reuse of the prepared state in the ordinary draw. The first beauty finished 0.508 s faster and the controls appeared 0.620 s earlier. Ten other shadow descriptors each changed from two observed cache hits to one hit and one compilation, adding 0.237 s of measured DXC. Other per-invocation durations also varied. The full-navigation compiler union grew by 0.624 s. One fixed-order instrumented pair cannot assign the entire 0.620 s change to this intervention or estimate a production median. The candidate still took 6.662 s longer than the 30 s warm target.

For a further isolated arm, start with the three exact Lee Perry-Smith skin variants, which consumed 0.538 s / 0.646 s in the two measured openings. Two tinted driver lens variants consumed 0.435 s / 0.448 s, and two CarConcept glass variants consumed 0.413 s / 0.420 s. Test the skin group alone first so that a loss of unrelated cache hits remains attributable. The measured windshield preparation provides a repeatable later scheduling boundary. It lasted 1.752 s / 1.758 s, including 1.688 s / 1.694 s before the final upload fence was requested. That interval includes ray geometry preparation, CPU scene traversal and upload submission. A scheduling arm can issue its exact recipes just before this stage and test whether the worker compilation finishes before each first ordinary draw. Direct-draw membership for these proposed families still requires measurement on the current build. [Candidate descriptor hashes and measured DXC](media/startup-beauty/e7fbdc8-terrain/terrain-report.json)

The two compact native traces reproduce the checked terrain report byte for byte using the command below. No new runtime assets or browser flags are required to analyze the records.

```powershell
python bench/transport/startup-beauty/terrain-report.py docs/media/startup-beauty/e7fbdc8-terrain
```
