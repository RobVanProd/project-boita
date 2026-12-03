# First validated V3 street frame

Native AMD RDNA 3, foreground Chrome, 1920 × 1080 high, V3 sunset, ten City vehicles. Source `ed73a172881c608efd596c00f3d323b45a15834b`. Module SHA-256 `35883e95ecdeeff7a8d41550db0157b7892143935daa2ee2a6d615270a6f7bb7`.

| Opening | Ready (s) | First validated beauty (s) | Settled draw (s) | First 24 max (ms) | Transferred bytes |
|---|---:|---:|---:|---:|---:|
| fill | 48.234 | 30.442 | 1.445 | 33.4 | 149,959,491 |
| plain | 36.827 | 26.077 | 1.189 | 33.4 | 16,461 |
| trace | 41.914 | 27.349 | 1.189 | 33.4 | 16,461 |

Before the first beauty requested its queue fence, 9.106 s elapsed. The fence completion callback arrived 18.238 s later. WebGPU API issue-to-return calls occupied 368.2 ms of browser-clock time. The first submission arrived after 4.3 ms. The interval from the first submit call to the final one returning was 9101.4 ms.

111 submissions contained 111 command buffers and 823 timestamped render/compute passes. Their GPU-clock intervals sum to 18.743 ms, with a 18.743 ms union in a 27317.567 ms span. The gaps inside the span total 27298.824 ms.

| Browser WebGPU API | Calls | Issue-to-return sum (ms) | Longest call (ms) | Known logical bytes | Unknown sizes |
|---|---:|---:|---:|---:|---:|
| copyExternalImageToTexture | 82 | 263.7 | 19.5 | 483,552,192 | 0 |
| createShaderModule | 515 | 21.2 | 1.2 | 0 | 0 |
| createBuffer | 5,850 | 20.9 | 0.3 | 67,608,348 | 0 |
| createBindGroup | 3,575 | 20.2 | 0.2 | 0 | 0 |
| createBindGroupLayout | 1,180 | 13.4 | 0.2 | 0 | 0 |
| writeBuffer | 5,250 | 12.2 | 0.1 | 2,693,344 | 0 |
| createRenderPipeline | 455 | 10.9 | 0.2 | 0 | 0 |
| createPipelineLayout | 455 | 2.1 | 0.1 | 0 | 0 |
| submit | 111 | 1.2 | 0.1 | 0 | 0 |
| writeTexture | 4 | 0.8 | 0.5 | 2,174,270 | 0 |
| createCommandEncoder | 111 | 0.7 | 0.1 | 0 | 0 |
| createTexture | 127 | 0.7 | 0.2 | 953,517,882 | 11 |
| copyTextureToTexture | 5 | 0.1 | 0.1 | 49,766,400 | 2 |
| createSampler | 7 | 0.1 | 0.1 | 0 | 0 |

Most frequent new vertex or compute pipeline labels during the beauty, counted by descriptor

- vertex_ShadowMaterial (283)
- vertex (42)
- vertex_BIOTA thin leaf (broadleaf, 230 micrometres) (9)
- vertex_BIOTA thin leaf (feather-palm, 280 micrometres) (8)
- vertex_Flotation ring (6)
- vertex_BIOTA thin leaf (fan-palm, 320 micrometres) (6)
- vertex_Bloom_separable (5)
- vertex_BIOTA thin leaf (sea-grape, 420 micrometres) (4)
- vertex_Moulded deck and gunwales (3)
- vertex_Lee Perry-Smith photographic skin (3)

| Slowest individual GPU passes | Submission | Time (ms) |
|---|---:|---:|
| renderContext_29 [output, normal, velocity, transport, depth] | 91 | 8.126 |
| renderContext_34 [SSGI] | 93 | 1.573 |
| renderContext_32 [ShadowMap, ShadowDepthTexture] | 10 | 1.376 |
| renderContext_30 [ShadowMap, ShadowDepthTexture] | 6 | 1.311 |
| renderContext_29 [output, normal, velocity, transport, depth] | 91 | 1.311 |
| renderContext_31 [ShadowMap, ShadowDepthTexture] | 9 | 1.180 |
| renderContext_33 [ShadowMap, ShadowDepthTexture] | 61 | 0.852 |
| renderContext_27 [TRAANode.resolve] | 95 | 0.131 |
| mipmapEncoder [rgba8unorm-srgb] | 4 | 0.066 |
| mipmapEncoder [rgba8unorm-srgb] | 5 | 0.066 |
| mipmapEncoder [rgba8unorm-srgb] | 7 | 0.066 |
| mipmapEncoder [rgba8unorm] | 12 | 0.066 |

| Longest uncovered GPU-clock gaps | Preceding pass | Following pass | Both submission indices |
|---:|---|---|---|
| 1997.341 ms | mipmapEncoder [rgba8unorm-srgb] | mipmapEncoder [rgba8unorm-srgb] | 4 → 5 |
| 1958.478 ms | mipmapEncoder [rgba8unorm] | mipmapEncoder [grass_medium_02_nor_gl] | 30 → 31 |
| 1800.536 ms | renderContext_31 [ShadowMap, ShadowDepthTexture] | renderContext_32 [ShadowMap, ShadowDepthTexture] | 9 → 10 |
| 1789.526 ms | renderContext_32 [ShadowMap, ShadowDepthTexture] | mipmapEncoder [rgba8unorm] | 10 → 11 |
| 1766.785 ms | mipmapEncoder [Occlusion.jpg] | renderContext_33 [ShadowMap, ShadowDepthTexture] | 60 → 61 |
| 1701.511 ms | renderContext_30 [ShadowMap, ShadowDepthTexture] | mipmapEncoder [rgba8unorm-srgb] | 6 → 7 |
| 1520.370 ms | mipmapEncoder [rgba8unorm] | mipmapEncoder [rgba8unorm] | 89 → 90 |
| 1160.380 ms | mipmapEncoder [rgba8unorm] | mipmapEncoder [Vehicle Emissive] | 17 → 18 |

797 passes used the mipmap encoder. 771 pass intervals quantized to zero. Using elapsed durations on the two nominal millisecond scales, the 27.299 s of gaps cannot fit into the pre-submission portion. Even allowing the entire interval from beauty start through the last submit return for earlier gaps leaves a conservative 18.193 s of uncovered interval after all commands were submitted. The bound assumes negligible clock-rate drift over this 27-second trace. It does not require aligning the two clock origins.

The instrumented warm navigation took 5.088 s longer than the plain one. The measured beauty was 1.271 s longer, and windshield preparation was 3.678 s longer. The warm transactions both transferred the same number of bytes.

The browser and GPU clocks have separate time origins. The GPU timestamps do not locate asynchronous compiler work, measure draw-bundle contents, or allocate a submission gap to a particular driver task. Logical resource counts can describe the same memory several times. The paired warm observations share a filled profile and each uses a fresh process. The standing three-pair gate remains separate.
