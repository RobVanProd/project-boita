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
