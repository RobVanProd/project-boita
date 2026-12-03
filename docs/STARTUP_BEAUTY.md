# What delayed the first V3 street frame

The default sunset street on production `ed73a17` took **36.827 s** to accept input on a warm relaunch. The first validated beauty draw occupied 26.077 s. A separate instrumented opening found that most of the first-draw interval lay between timestamped GPU passes. It also exposed 19 allocations and uploads of one immutable ambient-occlusion texture on the hero coupe.

The verified change reduces those 19 copies to one. In the measured candidate it eliminated **288 MiB** of logical base-level uploads, almost **384 MiB** of logical texture allocation and **198 mipmap passes**. Its ordinary warm launch took **36.812 s**. Production integrates the same change at `fe99c38`. The single matched pair supports the resource savings and leaves the integrated loading gate open.

## Ordinary production navigation

Every opening used Chrome 158 on the AMD Radeon RX 7800 XT (driver 32.0.32029.2010), native WebGPU High with both internal and output dimensions of 1920 × 1080. The registered default V3 camera, sunset weather, ten licensed City vehicles, launch meshes, settled shadows, gull preparation and readiness validation ran on the normal route. Each build had a new private profile for its fill, then a fresh browser process using the same filled profile for the measured warm opening. The production sequence ran first, with an unrelated short calibration before the private sequence. All six processes verified their module SHA and clean source before accepting the result. Each ordinary warm launch transferred 16,461 bytes.

| Ordinary launch | Production | Shared AO candidate | Candidate change |
|---|---:|---:|---:|
| New-profile readiness | 48.234 s | 45.453 s | −2.782 s |
| Warm readiness | 36.827 s | 36.812 s | −0.015 s |
| Warm first validated beauty | 26.077 s | 25.997 s | −0.080 s |
| Warm settled draw | 1.189 s | 1.220 s | +0.031 s |

One cold/warm pair per build cannot establish repeatability or a three-sample median. The measured warm times both exceed the 30 s target. [Ordinary and instrumented receipts](media/startup-beauty/c404f3f/comparison.json)

## Where the time went

The separate production trace took 41.914 s to reach control, 5.088 s longer than the plain warm opening. Windshield preparation increased by 3.678 s and the first validated beauty increased by 1.271 s. The timestamps below apply to that instrumented draw.

The CPU requested the draw's completion fence after 9.106 s and observed its callback another 18.238 s later. The probe found 368.2 ms elapsed inside selected native WebGPU calls. External-image uploads accounted for 263.7 ms, shader module creation for 21.2 ms, and synchronous creation of 455 render pipelines for 10.9 ms. Of those pipelines, 283 carried a ShadowMaterial vertex label. These issue-to-return times leave off-thread compiler, driver and queue operations unmeasured.

The 111 submissions contained 823 timestamped passes, including 797 mipmap passes. GPU pass intervals occupied 18.743 ms of a 27.318 s device-clock span. The longest individual pass measured 8.126 ms and wrote the main color, normal, velocity, transport and depth targets. The largest gaps between pass timestamps were 1.997 s between two mipmap submissions, 1.958 s between two more and 1.801 s between two shadow-map submissions. At the device's returned precision, 771 of the short pass intervals measured zero.

The measured gaps total 27.299 s. Even assigning the entire browser interval before the final submit returned to earlier gaps leaves at least 18.193 s in uncovered intervals after that submission, assuming negligible clock-rate drift. This bound uses elapsed spans, without assuming a shared clock origin. It places a substantial part of the delay downstream of JavaScript command submission. Unobserved transfers, compilation or driver scheduling may contribute. Their individual shares require separate evidence. [Sorted browser calls, GPU passes and submission gaps](media/startup-beauty/ed73a17/README.md) · [Compact raw trace](media/startup-beauty/ed73a17/trace.json.gz)

## Testing a specific cause

CarConcept's 456,075-byte occlusion JPEG has one sampler and 19 material references on UV1. The Three.js loader clones texture objects for that channel. Its WebGPU cache allocates by texture object, so first use uploads 19 separate 2048 × 2048 base levels and renders 19 complete mip pyramids. Sharing an equivalent immutable texture preserves the original image, sampling, UVs, per-material AO strength, geometry and mip generation. The CPU comparison verified the 19 named materials individually and compared position, normal and both UV buffers across all 49 meshes. [Source attribution and import signatures](media/startup-beauty/ed73a17/TEXTURES.md)

| Independent native GPU verification | Production | Shared AO candidate |
|---|---:|---:|
| AO base uploads / mip renders | 19 / 209 | 1 / 11 |
| All external-image uploads | 82 | 64 |
| Logical external upload bytes | 483,552,192 | 181,562,304 |
| Known logical texture allocation bytes | 953,517,882 | 550,864,722 |
| Mipmap passes / all timestamped passes | 797 / 823 | 599 / 625 |
| Queue submissions | 111 | 93 |
| Render pipelines created | 455 | 455 |
| Wait for the beauty fence callback | 18.238 s | 17.863 s |

The eleven unknown-format allocations in each trace were excluded from the byte estimate. A logical texture footprint expresses the declared format, extent, sample count and mip sizes. Physical driver residency was not measured. The private candidate is `c404f3f6a1aff8b5b08f2261014c89b9c6cc7b92`. The compared distributions shared the same 193 non-entry files. [Candidate timestamps](media/startup-beauty/c404f3f/README.md) · [Recorder, reproducible commands and clock boundaries](../bench/transport/startup-beauty/README.md)
## Native GPU-service thread during the first validated frame

A follow-up on integrated release `fe99c38` used native Chrome tracing to identify which process consumed the first-beauty interval. The AMD RDNA 3 foreground page used High 1920 × 1080, V3 sunset, ten City vehicles and the same readiness validation. The delivered entry digest was `dfb120551b737992de814dcbd4fe0a7aa7fa25b4709055a5392c780326506856`. The cold, uninstrumented warm and Dawn-traced warm openings accepted input at 47.795, 37.314 and 36.853 s. An unrelated CPU worker ran from approximately 11:11:50 to 11:12:05 ET, overlapping the end of the fill and the start of the plain warm launch. The later instrumented page opened after 11:12:37 ET. Each condition has one sample.

| Window on the instrumented launch | Window elapsed | Dawn wire-handler elapsed union | Handler thread CPU |
| --- | ---: | ---: | ---: |
| First beauty through the validation-fence completion | 25.969 s | 25.403 s across 473 slices | 25.005 s |
| Fence request through completion | 16.968 s | 16.854 s across 343 slices | 16.589 s |

These intervals come from the GPU process's `WebGPUDecoderImpl::HandleDawnCommands` event. The handler's slices did not overlap. Chrome provided elapsed and thread-clock duration for every slice. Clipping the thread clock conservatively at the interval boundaries bounds post-fence CPU use at 16.5886–16.5891 s. Two independently observed renderer mark offsets differed by 0.117 ms. CPU time in the GPU-service thread therefore accounts for much of this wait. Driver code, pipeline creation and transfers can all run within the handler. This trace did not expose its native pipeline or shader child events, so their relative costs remain unmeasured.

All 266 shadow-labeled vertex module submissions supplied distinct WGSL source strings. Of 282 calls pairing shadow vertex and fragment labels, 267 pairs had distinct exact source text. These counts preserve lexical differences, including possible generated names or comments. The study did not compare complete pipeline descriptors or compiled shader binaries. They do not justify interning variants based on labels or code length. [Timing report](media/startup-beauty/fe99c38-wire/native-report.json) · [Compact native events and original digest](media/startup-beauty/fe99c38-wire/manifest.json) · [Native trace replay](../bench/transport/startup-beauty/README.md)


### Native compiler attribution on the same warm profile

A second instrumented launch reused the exact browser profile and installed module above. It enabled the literal Perfetto categories emitted by the bundled Dawn library in addition to Chromium's wire categories. It reached control in 41.451 s. The first beauty through its queue-fence completion took 27.066 s, with 18.150 s after the fence request. The two independent clock anchors disagreed by 0.060 ms. The earlier plain warm launch on this profile was 37.314 s. None of these traces changes the three-pair timing gate. [Profile reuse receipt](media/startup-beauty/fe99c38-native/navigation.json)

| Native GPU-service event | First beauty elapsed union | After the fence request |
| --- | ---: | ---: |
| Handling Dawn command packets | 26.737 s | 18.034 s |
| Creating render pipelines | 25.274 s | 16.979 s |
| D3D12 shader compilation | 25.043 s | 16.850 s |
| Microsoft DXC compiler scope | **23.160 s** | **15.517 s** |
| Tint HLSL generation | 1.764 s | 1.265 s |
| Creating WebGPU shader modules | 1.082 s | 0.815 s |
| Native queue submission | 0.047 s | 0.032 s |

All 526 DXC intervals fell within a D3D12 shader compilation scope and within exactly one native render-pipeline creation scope on the same GPU-service thread. The same relation holds for all 277 DXC intervals overlapping the post-fence window. The table gives each scope's elapsed union. Parent timings already include their children. These recording-clock figures identify a compiler critical path. The earlier wire-only capture independently measured actual service-thread CPU time. [Sorted native CPU events, parent containment and label groups](media/startup-beauty/fe99c38-native/native-report.json)

Across the first beauty, shadow-labeled pipelines contained 282 DXC invocations totaling 5.935 s. The entire shadow pipeline scope occupied 6.460 s. After the fence request, DXC within shadow pipelines accounted for only 1.224 s of the 15.517 s of compiler work. Other post-fence contributions included 1.308 s within generic MeshStandardNodeMaterial pipelines, 0.531 s in broadleaf foliage, 0.429 s in driver lenses and 0.418 s in coupe glass. These are observed native parent labels. They identify the affected shader families without implying that their code is interchangeable. [Compact GPU-service trace and digest of the original recording](media/startup-beauty/fe99c38-native/manifest.json)

**Next controlled measurement.** On two fresh foreground processes sharing the filled profile, compute SHA-256 of the exact WGSL plus entry points and specialization constants after readiness and compare the resulting multisets across relaunches. Preserve descriptors for binding layouts, render states, target formats and vertex input when testing complete pipeline equality. Query Dawn's D3D12 compiled-shader cache counters before and after each launch, alongside native pipeline parents and DXC outcomes. The pinned Dawn source attempts to load validated cached bytecode before falling back to compilation. The present trace proves DXC ran on 526 invocations. Generic cache-hit events carried no resource key, and the requested graphics-pipeline-state histogram was empty. Whether nominally equivalent source/configurations miss a consulted cache across relaunches remains open. [Pinned D3D12 shader cache path](https://dawn.googlesource.com/dawn/+/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/d3d12/ShaderModuleD3D12.cpp) � [Pinned HLSL and DXC scopes](https://dawn.googlesource.com/dawn/+/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/d3d/ShaderUtils.cpp)
## Two warm relaunches with identical shader inputs

On the integrated dashboard release, all **515 WGSL modules** and all **455 render-pipeline creation calls** matched across two fresh Chrome processes. There were 425 distinct full pipeline descriptors, covering 50 distinct explicit/automatic layout descriptions, 38 vertex-stage/fragment-stage option configurations and eight fixed-function configurations. Among the matched calls, **the same 356 descriptors reached DXC on both launches**. The remaining 69 distinct descriptors had only cache hits on their observed shader stages. Repeated compilation took 21.972 s and 22.357 s.

| Ordinary V3 sunset, 1920 × 1080 High | First warm process | Second warm process |
|---|---:|---:|
| Instrumented navigation to control | 36.659 s | 37.042 s |
| App first validated beauty | 25.783 s | 26.214 s |
| Native render-pipeline creations | 456 | 456 |
| Native D3D12 shader scopes | 852 | 852 |
| Shader scopes with a cache-hit marker and no DXC | 402 | 402 |
| Shader scopes with DXC and no cache-hit marker | 450 | 450 |
| Shader scopes with both or neither | 0 | 0 |

The two measured processes reused a single browser profile following an ordinary 44.769 s cache fill. The exact entry digest was `b3938ce0837f66f54e34376fc1e984634a9902aaa7e93915cc007621774217ec`. Git comparison verified identical renderer source, lockfile and Vite configuration between the captured `f54c17e` preview and shipping runtime source `6b0cf0c`. Both warm launches reported Chrome 158.0.8127.89 and the same AMD RDNA 3 device. The fresh-process instrumented pair does not establish the ordinary three-sample 30 s warm-start gate. [Renderer source and build receipt](media/startup-beauty/f54c17e-cache/source-identity.json) · [Navigation and cache directory checkpoints](media/startup-beauty/f54c17e-cache/navigation.json)

The recorder captured WGSL and explicit WebGPU dictionaries at creation time, then hashed them after the production readiness checks. It preserved stage entry points, specialization constants, vertex buffer layouts, bind-group entries in binding order, depth, blend, target and multisample state. All 455 application requests joined to equal-count native same-label groups on one GPU-service thread in synchronous wire order. One extra native pipeline was outside those application requests. Among the joined requests, 262 had a hit on one stage and DXC on the other, 94 compiled both stages, 69 hit both stages and 30 repeated requests had no nested shader-compile scope. Every submitted descriptor and its stage-outcome combination repeated across launches. [Exact fingerprint overlap and per-pipeline cache outcomes](media/startup-beauty/f54c17e-cache/cache-pair.json)

The native classifier considers events only inside the individual D3D12 shader scope on the same thread. Chromium's successful memory-cache lookup can emit a duration or an instant event. Dawn's compiled-shader lookup runs DXC when it falls back to generating bytecode. The study therefore distinguishes a successful observed lookup from an actual compilation. No split per cause is available for missing, disabled or invalidated records. The separate browser-wide compiled-shader histogram returned no records. [Chromium's memory-cache lookup](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.89/gpu/command_buffer/service/memory_cache.cc) · [Dawn's scoped compiled-shader lookup](https://dawn.googlesource.com/dawn/+/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/native/d3d12/ShaderModuleD3D12.cpp)

The profile's `Default/DawnWebGPUCache` held 330 files occupying 28,064,741 bytes after the fill. Both warm closes retained 331 files occupying 28,083,896 bytes. The metadata fingerprints changed on both closes. These totals cover filesystem allocation structures and blobs; they do not measure resident shader bytecode or identify eviction. The captured browser switches showed no explicit GPU-cache size override.

**Next control.** Chromium's default Dawn memory cache uses a desktop base limit of 6 MiB, with a possible factor of two from the aggressive shader-cache-limits feature. Run a fresh cache fill and one instrumented warm relaunch for each of two process settings: unchanged Chrome defaults and a 64 MiB base cache limit. Keep scene inputs, browser, source and WebGPU descriptors fixed. A drop in fallback invocations and DXC time under the second setting would implicate effective cache capacity. A browser flag is a diagnostic lever. Production clients require a renderer-side reduction in the shader working set if capacity proves causal. [Dawn cache construction](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.89/gpu/command_buffer/service/dawn_caching_interface.cc) · [Desktop limit](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.89/gpu/config/gpu_preferences.h) · [Limit override and feature multiplier](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.89/gpu/config/gpu_preferences.cc)

### Fresh cache-budget control

Two further independent profiles tested the unchanged `f54c17e` build. Each performed one ordinary fill and one instrumented warm relaunch. The default arm ran first. The second arm supplied Chrome's GPU disk-cache size switch on both processes. Chrome confirmed `--gpu-disk-cache-size-kb=65536` in the second browser process and no override in the first.

| Native observation | Default | Requested 64 MiB base budget |
|---|---:|---:|
| Fresh-profile readiness | 45.524 s | 44.953 s |
| Instrumented warm readiness | 36.302 s | 37.074 s |
| Warm DXC elapsed union | 21.572 s | 22.212 s |
| Native shader-stage hit / DXC fallback | 402 / 450 | 402 / 450 |
| Distinct pipeline descriptors reaching DXC | 356 | 356 |
| After-close DawnWebGPUCache files / bytes | 331 / 28,083,896 | 331 / 28,083,896 |

All 515 module hashes, all 455 submitted descriptors and each descriptor's stage-outcome combination repeated. The browser-level switch produced no observed compilation or readiness benefit in this comparison. This is a one-pair instrumented result and does not qualify the default production startup gate. [Comparison and both sets of exact native outcomes](media/startup-beauty/f54c17e-budget/comparison.json)

Pinned Chromium code distinguishes the host-side disk cache from Dawn's GPU-process in-memory cache. The host-side disk backend and a serialized GPU program-cache preference consult the browser's computed budget. Dawn's default memory-cache factory calls the budget getter within its own process. The GPU child command-line forwarding lists for this Chrome version do not explicitly list the disk-cache-size switch. The recorded browser switch proves the request reached the browser. Its effective limit in the GPU child was unmeasured. The evidence supports leaving this flag out of production and investigating native pipeline demand. [GPU process switch forwarding](https://github.com/chromium/chromium/blob/1de57fa19722fa6d6841d4f596c394d015580656/content/browser/gpu/gpu_process_host.cc) · [Program-cache preference](https://github.com/chromium/chromium/blob/1de57fa19722fa6d6841d4f596c394d015580656/content/browser/gpu/gpu_data_manager_impl_private.cc) · [Host disk-cache construction](https://github.com/chromium/chromium/blob/1de57fa19722fa6d6841d4f596c394d015580656/gpu/ipc/host/gpu_disk_cache.cc)
