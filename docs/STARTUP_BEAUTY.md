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
