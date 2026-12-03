# First validated beauty on the ordinary V3 opening

The recorder locates caller-visible WebGPU costs, labels command-buffer submissions and measures time inside GPU render and compute passes. The original native production comparison and raw receipts are in the [V3 startup study](../../../docs/STARTUP_BEAUTY.md).

## Reproduce

Serve the verified production build with its installed ten-vehicle fleet. The example selects the original ed73a17 launch on the study workstation. Supply the local port, exact served module SHA-256 and clean source revision of the instance under test. Run from the repository with its dependencies installed and the native GPU exclusively available. Give each run a new output directory. The CPU test uses a mock graphics device.

~~~powershell
$tool = "bench/transport/startup-beauty"
node --test "$tool/probe.test.mjs"
New-Item -ItemType Directory -Force bench/results/startup-trace | Out-Null
node "$tool/run.mjs" http://127.0.0.1:5205 bench/results/startup-trace/trace1 35883e95ecdeeff7a8d41550db0157b7892143935daa2ee2a6d615270a6f7bb7 ed73a172881c608efd596c00f3d323b45a15834b plain-first
~~~

The runner performs an ordinary cache fill, then a plain opening and an instrumented opening in two fresh foreground Chrome processes using that profile. An independent repetition can reverse the two warm openings with the final argument `trace-first`. Each visits `/?quality=high`. The checks cover the V3 sunset camera, native AMD RDNA 3 WebGPU, 1920 × 1080 output and internal resolution, focus, camera-ready state, five City families and ten placements, exact source and delivered JS digest, and reported errors. Both warm openings retain the first 24 controllable intervals and the application's original performance measures. The separate timing gate uses its existing unmodified three-pair recorder. The diagnostic has its own overhead.

## Capture boundary

The probe arms in the first existing queue-fence completion callback, immediately before the ordinary program resumes from windshield preparation. This opening's first beauty runs in that continuation. The tour recorder's next-animation-frame trigger would miss it. The beauty's own fence request disables instrumentation. After the app has cleared its independent settled-shadow and gull validation, published readiness and delivered at least 32 callbacks, the probe resolves the timestamp queries and reads them back. The summary uses the exact production `biota-first-draw` start to discard prep work in the short arming lead-in. An unexpected fence or measure sequence, missing pass submission or unusable timestamp invalidates the trace. Reordered startup candidates need their own validated boundaries.

## Read the measurements

| Evidence | Interpretation |
| --- | --- |
| `navigation.json`, `plain.json.gz`, `trace.json.gz`, `fill.json.gz` | Navigation and control samples, source digest, hardware identity and raw records. Compare uninstrumented and instrumented opening times before interpreting a trace. A single pair cannot establish the warm median. |
| `breakdown.json → cpu` | Elapsed performance-clock time before the fence request, waiting for its completion callback, and from that callback to production validation. Narrow issue-to-return timings cover shader modules, pipeline and binding creation, command submission, allocations and resource transfer calls. Raw async pipeline events also retain promise settlement times when available. |
| `trace.json.gz → trace.submissions / passes` | Command-buffer membership, encoder and attachment labels, render/compute pass identity, bound pipeline families, draws, bundles and dispatches. Each render bundle is counted as one execution; draws inside previously recorded bundles are opaque. |
| `breakdown.json → gpu` | Sum and union of timestamped pass intervals, span from first pass start to last pass end, and gaps inside that span. Groups preserve target names, formats and pass labels. Timestamps have device/browser precision and can quantize short passes to zero. Bind counts identify the programs used by a pass. Per-material time requires a more isolated capture. |
| Per-method resource counts and bytes | Full logical buffers including mapped-at-creation buffers, known texture footprints including mips and MSAA, logical upload or encoded copy extents. Write-texture events preserve the supplied view length and layout. Unsupported format footprints remain unknown. Allocation, upload and copy can each describe the same memory. These counters cannot measure physical residency. |

Long API issue-to-return times demonstrate caller-visible blocking at those methods. CPU time between measured calls also includes Three.js graph generation, JS, browser overhead and startup bookkeeping. Driver and compiler workers can continue after an API returns. Time inside timestamped passes includes waits that occur between their endpoints. Gaps can contain copies, queue starvation or driver scheduling. The CPU and GPU clocks have independent origins. Neither the amount of GPU execution after the fence request nor asynchronous compiler time follows by subtracting the two clocks. A remaining gap would require a driver/OS trace for attribution. GPU query readback occurs after the observed readiness interval.

The probe uses the same native WebGPU pass timestamp and query-resolution mechanism as [the world tour recorder](../world-timestamps.mjs). It does not add an application flag, await compilation or insert an extra fence during preparation. The diagnostic requests the timestamp-query feature and adds two timestamp slots per instrumented pass.

## Replay the archived measurements offline

These commands read the compact native receipts and the checked-in CarConcept manifest. Running the signature command also loads the model and decodes its image with the repository's CPU decoder. To reconstruct the candidate signature, supply a checkout containing that private candidate. The traced hardware comparison requires the optional installed City fleet. The analysis scripts do not require the fleet's proprietary source textures.

~~~powershell
python bench/transport/startup-beauty/report.py docs/media/startup-beauty/ed73a17
python bench/transport/startup-beauty/textures.py docs/media/startup-beauty/ed73a17 .
python bench/transport/startup-beauty/compare.py docs/media/startup-beauty/ed73a17 docs/media/startup-beauty/c404f3f
node --import tsx bench/transport/startup-beauty/carconcept-signature.mjs .
~~~

## Native Dawn CPU event capture

The two archived V3 captures each observed 266 vertex modules labeled ShadowMaterial. Their source lengths fall into 16 buckets. Among 455 pipeline creations, 282 paired shadow vertex and fragment labels. Another paired a shadow vertex with a bloom fragment. Module labels and code lengths cannot establish identical compiled shaders or pipeline state.

The next diagnostic runs the same ordinary V3 route with a fresh-profile fill, plain warm relaunch and native Dawn warm relaunch. Add the final instrument argument `dawn` to the existing command. This mode requests Chromium trace categories for Dawn, GPU-service work and browser user timing. It adds two clock anchors, three existing queue-fence witnesses, and groups exact shadow vertex/fragment source strings after readiness. The recorder exports only the source group counts. Pipeline specialization, vertex layouts, binding layouts, render states and driver caches can still differ between entries in a source group.

~~~powershell
node bench/transport/startup-beauty/run.mjs <local-origin> <new-directory> <module-sha256> <clean-source-sha> plain-first dawn
python bench/transport/startup-beauty/dawn-report.py <new-directory>
node --test bench/transport/startup-beauty/dawn.test.mjs bench/transport/startup-beauty/probe.test.mjs
python bench/transport/startup-beauty/dawn-report.test.py
~~~

Chrome 158.0.8127.89 installed on the study machine includes native Dawn API event names, D3D12 command recording and graphics-pipeline cache hit/miss histogram names. The reporter requires real native pipeline and shader events from the GPU process, identifiable marks on the renderer clock and a complete three-fence opening. It clips events to first beauty and to the post-submission wait and reports both summed elapsed time and the union of overlapping intervals. The browser-wide histogram snapshot is secondary and can be empty. Every CPU interval can include blocking. Missing transfer events do not establish zero driver copy work. Public source explains the native event and the D3D12 PSO cache timer. [Dawn device API traces](https://dawn.googlesource.com/dawn/+/59db6d898ffb6a5c68c654262b67416f171b4e22/src/dawn/native/Device.cpp) · [D3D12 graphics pipeline creation](https://dawn.googlesource.com/dawn/+/9c2fb609d69308ce85d905d4d963a03bd4d911d7/src/dawn/native/d3d12/RenderPipelineD3D12.cpp)

If native shadow-labeled pipeline intervals occupy a large share of the post-fence wait, test one cache/reuse change only after checking equivalent complete pipeline descriptors. If transfer spans dominate, an intervention moving those exact uploads before the same validation can be compared with the existing ordinary control. If the trace leaves most time unclassified, capture driver-level engine and CPU scheduling evidence before changing renderer behavior.

The archived integrated wire-only capture retains both browser clock anchors plus GPU-process event intervals, labels, transfer-byte annotations and thread-clock durations. The `--wire-only` option permits an explicitly incomplete attribution when native device API subevents are absent. It still requires valid anchors, the production startup boundaries and native Dawn wire intervals.

~~~powershell
python bench/transport/startup-beauty/dawn-report.py docs/media/startup-beauty/fe99c38-wire --wire-only
~~~


On Chrome 158, Chromium's Dawn wire decoder emits in `disabled-by-default-gpu.dawn`, and Dawn's native Perfetto namespace uses the literal `gpu.dawn` category and subcategories. The decoder tracing alone can expose the command handling window without native API slices. A final command argument naming an earlier verified output directory reopens its profile for one additional instrumented launch. The runner verifies that this profile has ordinary fill and warm controls with the same URL, source and entry digest. [Chrome 158's pinned Dawn revision](https://chromium.googlesource.com/chromium/src/+/refs/tags/158.0.8127.89/third_party/dawn) � [Native trace category declarations](https://dawn.googlesource.com/dawn/+/6e24542436a3ef58d4a1110f01712da9afbff3e3/src/dawn/platform/tracing/trace_categories.h)


## Compare repeated warm compiler requests

The cache-pair mode performs one ordinary fill and two fresh Chrome relaunches in that same profile. Both warm pages trace Dawn and collect complete submitted render-pipeline descriptors. Supply the same clean native build, source revision and digest. WGSL, bind-group entries, explicit pipeline layouts, shader entry points and constants, vertex input, blend/target/multisample/depth state are fingerprinted after readiness with SHA-256. Only hashes and labels are exported. Descriptor keys are sorted and explicit bind-group entries are sorted by binding. Labels are excluded from identity. The profiler rejects an unresolved explicit layout or unexpected shader compilation hint. The two traced timings are diagnostic.

~~~powershell
node bench/transport/startup-beauty/run.mjs <local-origin> <new-directory> <module-sha256> <clean-source-sha> plain-first cache-pair
python bench/transport/startup-beauty/cache-pair.py <new-directory>
~~~

The per-stage cache classifier requires same-thread containment inside a real D3D12 shader compilation scope. It accepts duration and instant cache-hit events. A DXC child shows shader compilation on the fallback path; a cache-hit marker without DXC is reported as an observed native cache hit. If both or neither are present, preserve that result. Joined pipeline rows require an equal number of same-label JavaScript and native synchronous calls in wire order on one GPU service thread; skipped groups remain visible. The browser-wide `D3D12.CompileShader` histogram query is secondary. The runner records only file counts, sizes and timestamps under the profile's graphics cache directories after each browser exits. These metadata cannot identify a particular stored driver key.

To isolate browser cache capacity, run two fresh profiles to new directories using `budget-default` and `budget-64m` as the final instrument argument. Each arm performs a cache fill followed by one fingerprinted warm relaunch. Only the larger arm adds `--gpu-disk-cache-size-kb=65536` on both processes. The runner checks Chrome's observed switch on the warm process. Analyze the two folders in default-first order with `python bench/transport/startup-beauty/cache-pair.py <default-folder> <64m-folder>`. The application and its runtime configuration are unchanged by both bench modes. Keep ordinary three-sample gate testing independent.
