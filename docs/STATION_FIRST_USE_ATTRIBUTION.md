# First-use frame intervals at the wet station

The first 120-pose station traversal on shoreline source `d1c0706` missed its pacing gate at 28.45 fps, 50.0 ms p95 and 66.7 ms p99. Thirteen callback intervals exceeded the 33.33 ms budget plus its 0.2 ms timing tolerance. Twelve ended within 0.6 ms of the preceding update and render returning, after accounting for delivery relative to the browser's animation-frame timestamp. The thirteenth contained a 57.8 ms gap after the preceding render call. All 120 camera, fleet and detail fingerprints repeated on all three warmed traversals. [Ordinary station receipt](media/coastal-d1c0706/station-first-playable.json.gz)

| Delivered callback | Callback interval | Preceding world update | Preceding render submission | Prior step end to this step start |
|---:|---:|---:|---:|---:|
| 74 | 66.7 ms | 2.1 ms | 60.3 ms | 0.4 ms |
| 114 | 66.7 ms | 1.9 ms | 63.3 ms | 0.4 ms |
| 115 | 100.0 ms | 1.9 ms | 32.3 ms | 57.8 ms |

At pose 115, the preceding step started 11.0 ms after its animation-frame timestamp. The next step started 3.0 ms after its timestamp. The four terms reconcile the 100.0 ms interval: 11.0 + 34.2 + 57.8 − 3.0. The 57.8 ms includes collection of the preceding camera/fleet witness and browser scheduling. The existing gate did not time those separately. At the same pose the three warmed callbacks measured 33.4, 16.6 and 16.7 ms, with 0.3–0.4 ms gaps after submission. The rolling camera move averaged 27.27 fps on its first traversal and 31.69 fps on the warmed traversals. The stationary part of the first run averaged 30.70 fps. The peak equals the published 100 ms first-use ceiling. The percentile failures remain the established station result.

The V2 wet startup spent 6.175 s preparing windshield rays, 29.823 s validating the first draw with 14 launch meshes, and 2.012 s on the settled draw with three gull meshes. The station controller began its first update 100.4 ms after readiness, following capture setup and camera registration. The 100.0 ms peak occurred at pose 115, several seconds into the traversal.

The separate ordinary V6 tour took 127.9 ms from controller start to its first observer callback. Its first rAF timestamp lay 81.5 ms after controller start. Callback delivery followed another 46.4 ms later. The detector registers its callback after releasing the production animation loop. The first telemetry row covers a separate 33.1 ms interval with 2.4 ms update and 36.7 ms submission. The V6 startup recorded the first validated draw and 2.627 s of tour preparation. This route has its own preparation branch. The controller reported no long-task entry during this first tour. Those timings alone cannot establish the source of the observer delay. [Ordinary tour receipt](media/coastal-d1c0706/tour-first.json.gz)

### Matched native diagnostic

The focused Chrome trace used the same native 1080p station, source, starting camera and all **240 first/warm camera, fleet and detail fingerprints**. It time-stamped frame requests, callback delivery, rendering submissions and witness collection. Nonblocking queue witnesses at poses 73, 113 and 114 recorded when each queue-completion promise delivered in JavaScript. The traced first lap peaked at **66.7 ms**, and the warmed lap at 50.1 ms. The ordinary 100.0 ms peak did not recur. Witness collection took 0.037–0.153 ms over the 76 monitored frames. [Two-lap frame and pose record](media/coastal-d1c0706/station-timeline/timeline-foreground.json)

The longest monitored late gap fell between the witness at 115 and the callback at 116. It lasted 27.277 ms. On the renderer main thread, garbage-collection intervals covered 17.432 ms. On a separate GPU-service CPU thread, shader compilation covered 15.278 ms. Their clocks intersected for **13.458 ms**, giving 19.252 ms covered by at least one of these classes. Adding the two durations would count concurrent work twice. The warmed gap at the same pose was 0.728 ms. The witnesses at 113 and 114 delivered 152.881 ms and 155.199 ms after their queue requests on the first lap. Those intervals include renderer-main callback scheduling. [Interval joins and per-thread overlap](media/coastal-d1c0706/station-timeline/attribution.json)

All four DXC calls found in the trace ran on one GPU-service thread during the first lap. Each was contained within the first of the two observed D3D12 shader-stage scopes in its native render-pipeline request. The four newly created shader modules were all labelled `vertex_ShadowMaterial`. The trace does not record WGSL fingerprints, the originating object or the shadow cascade for these requests. The native parent labels below identify the measured family and runtime instances.

| Last marked callback at compiler entry | Native pipeline label | DXC elapsed | DXC thread CPU |
|---:|---|---:|---:|
| 1 | `renderPipeline_ShadowMaterial_1273` | 24.568 ms | 24.437 ms |
| 113 | `renderPipeline_ShadowMaterial_1305` | 23.940 ms | 23.852 ms |
| 114 | `renderPipeline_ShadowMaterial_1305` | 23.437 ms | 23.365 ms |
| 115 | `renderPipeline_ShadowMaterial_1304` | 28.163 ms | 27.982 ms |

The trace establishes first-use shadow compilation in this section and concurrent renderer GC during this particular late callback. It cannot assign a cause to the missing 57.8 ms of the separate ordinary capture, or measure GPU pass execution or scanout. The 66.7 ms callbacks at ordinary poses 74 and 114 still have their separate submission-heavy signature. Native GPU-service work ran concurrently with the application and must not be added to its wall time.

### Reproduction

The offline analysis runs against the published raw station record and the compact native trace. The original 9,529,863-byte Chrome trace and the compact 509,971-byte trace give byte-identical attribution reports. The compact file retains timing scopes, labels, renderer marks and thread identifiers needed by this analysis. [Trace fingerprints](media/coastal-d1c0706/station-timeline/trace-manifest.json)

```powershell
python bench/transport/station-frame-gap.py docs/media/coastal-d1c0706/station-first-playable.json.gz docs/media/coastal-d1c0706/tour-first.json.gz
python bench/transport/station-timeline-report.py docs/media/coastal-d1c0706/station-timeline docs/media/coastal-d1c0706/station-first-playable.json.gz
python bench/transport/station-timeline.test.py
```

For a new native capture, use a disposable checkout containing these bench helpers, with project dependencies and access to the local licensed preview. The measured recorder's base Git blob is `4b497d5b223f66277239bbb50503422982f159c7`. Apply the archived patch in that checkout before running the diagnostic.

```powershell
git hash-object bench/transport/submission-study.mjs
git apply --check docs/media/coastal-d1c0706/station-timeline/submission-study.patch
git apply docs/media/coastal-d1c0706/station-timeline/submission-study.patch
node bench/transport/submission-study.mjs http://127.0.0.1:5211 bench/results/d1c-station-native timeline foreground first-playable
python bench/transport/station-timeline-report.py bench/results/d1c-station-native docs/media/coastal-d1c0706/station-first-playable.json.gz
```
