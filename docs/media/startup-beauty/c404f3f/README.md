# First validated V3 street frame

Native AMD RDNA 3, foreground Chrome, 1920 × 1080 high, V3 sunset, ten City vehicles. Source `c404f3f6a1aff8b5b08f2261014c89b9c6cc7b92`. Module SHA-256 `1f2f497e06c0acac9b50b751df530c9c33d7c4a8aabb77ca53d6a8de1b933e7e`.

| Opening | Ready (s) | First validated beauty (s) | Settled draw (s) | First 24 max (ms) | Transferred bytes |
|---|---:|---:|---:|---:|---:|
| fill | 45.453 | 27.235 | 1.205 | 33.5 | 149,959,896 |
| plain | 36.812 | 25.997 | 1.220 | 33.4 | 16,461 |
| trace | 41.418 | 26.686 | 1.216 | 33.4 | 16,461 |

Before the first beauty requested its queue fence, 8.818 s elapsed. The fence completion callback arrived 17.863 s later. WebGPU API issue-to-return calls occupied 275.0 ms of browser-clock time. The first submission arrived after 4.4 ms. The interval from the first submit call to the final one returning was 8813.1 ms.

93 submissions contained 93 command buffers and 625 timestamped render/compute passes. Their GPU-clock intervals sum to 18.219 ms, with a 18.219 ms union in a 26652.443 ms span. The gaps inside the span total 26634.224 ms.

| Browser WebGPU API | Calls | Issue-to-return sum (ms) | Longest call (ms) | Known logical bytes | Unknown sizes |
|---|---:|---:|---:|---:|---:|
| copyExternalImageToTexture | 64 | 176.2 | 18.5 | 181,562,304 | 0 |
| createBuffer | 5,850 | 21.9 | 0.2 | 67,608,348 | 0 |
| createShaderModule | 515 | 20.5 | 0.8 | 0 | 0 |
| createBindGroup | 3,377 | 20.1 | 0.2 | 0 | 0 |
| createBindGroupLayout | 1,180 | 11.9 | 0.2 | 0 | 0 |
| createRenderPipeline | 455 | 10.1 | 0.2 | 0 | 0 |
| writeBuffer | 5,250 | 8.6 | 0.1 | 2,693,344 | 0 |
| submit | 93 | 2.0 | 0.1 | 0 | 0 |
| createPipelineLayout | 455 | 1.2 | 0.1 | 0 | 0 |
| createTexture | 109 | 1.1 | 0.1 | 550,864,722 | 11 |
| writeTexture | 4 | 1.0 | 0.6 | 2,174,270 | 0 |
| createCommandEncoder | 93 | 0.3 | 0.1 | 0 | 0 |
| copyTextureToTexture | 5 | 0.1 | 0.1 | 49,766,400 | 2 |
| createSampler | 7 | 0.0 | 0.0 | 0 | 0 |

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
| renderContext_29 [output, normal, velocity, transport, depth] | 73 | 8.126 |
| renderContext_31 [ShadowMap, ShadowDepthTexture] | 9 | 1.507 |
| renderContext_34 [SSGI] | 75 | 1.507 |
| renderContext_32 [ShadowMap, ShadowDepthTexture] | 10 | 1.376 |
| renderContext_30 [ShadowMap, ShadowDepthTexture] | 6 | 1.311 |
| renderContext_29 [output, normal, velocity, transport, depth] | 73 | 1.311 |
| renderContext_33 [ShadowMap, ShadowDepthTexture] | 50 | 0.852 |
| renderContext_27 [TRAANode.resolve] | 77 | 0.197 |
| renderContext_28 [rgba16float, depth24plus] | 76 | 0.131 |
| mipmapEncoder [rgba8unorm-srgb] | 4 | 0.066 |
| mipmapEncoder [rgba8unorm-srgb] | 7 | 0.066 |
| mipmapEncoder [rgba8unorm] | 14 | 0.066 |

| Longest uncovered GPU-clock gaps | Preceding pass | Following pass | Both submission indices |
|---:|---|---|---|
| 1934.754 ms | mipmapEncoder [rgba8unorm] | mipmapEncoder [grass_medium_02_nor_gl] | 30 → 31 |
| 1928.856 ms | mipmapEncoder [rgba8unorm-srgb] | mipmapEncoder [rgba8unorm-srgb] | 4 → 5 |
| 1750.335 ms | renderContext_32 [ShadowMap, ShadowDepthTexture] | mipmapEncoder [rgba8unorm] | 10 → 11 |
| 1712.128 ms | renderContext_30 [ShadowMap, ShadowDepthTexture] | mipmapEncoder [rgba8unorm-srgb] | 6 → 7 |
| 1711.407 ms | mipmapEncoder [Powdercoat_N.png] | renderContext_33 [ShadowMap, ShadowDepthTexture] | 49 → 50 |
| 1710.555 ms | renderContext_31 [ShadowMap, ShadowDepthTexture] | renderContext_32 [ShadowMap, ShadowDepthTexture] | 9 → 10 |
| 1509.687 ms | mipmapEncoder [rgba8unorm] | mipmapEncoder [rgba8unorm] | 71 → 72 |
| 1153.630 ms | mipmapEncoder [rgba8unorm] | mipmapEncoder [Vehicle Emissive] | 17 → 18 |

599 passes used the mipmap encoder. 587 pass intervals quantized to zero. Using elapsed durations on the two nominal millisecond scales, the 26.634 s of gaps cannot fit into the pre-submission portion. Even allowing the entire interval from beauty start through the last submit return for earlier gaps leaves a conservative 17.817 s of uncovered interval after all commands were submitted. The bound assumes negligible clock-rate drift over this 27-second trace. It does not require aligning the two clock origins.

The instrumented warm navigation took 4.607 s longer than the plain one. The measured beauty was 0.688 s longer, and windshield preparation was 3.574 s longer. The warm transactions both transferred the same number of bytes.

The browser and GPU clocks have separate time origins. The GPU timestamps do not locate asynchronous compiler work, measure draw-bundle contents, or allocate a submission gap to a particular driver task. Logical resource counts can describe the same memory several times. The paired warm observations share a filled profile and each uses a fresh process. The standing three-pair gate remains separate.
