# Photographed skin shaders during windshield preparation

On the production shoreline build, starting three photographed-skin pipelines during windshield geometry preparation removed all six DXC invocations from their ordinary first-beauty draws. The candidate became controllable in **36.379 s**. It remained 6.379 s above the 30 s warm-start target. One fixed-order instrumented pair supports keeping this scheduling change experimental.

| Native 1080p V3 sunset | Warm control | Warm skin replay |
|---|---:|---:|
| Visible and controllable | 37.661 s | 36.379 s |
| Start of windshield preparation | 8.660 s | 7.858 s |
| Windshield preparation duration | 1.728 s | 1.844 s |
| Start of first beauty | 10.387 s | 9.702 s |
| Validated first beauty duration | 26.064 s | 25.470 s |
| Skin DXC inside ordinary first-beauty requests | 0.587 s | 0.000 s |
| All first-beauty DXC wall-time union | 22.325 s | 21.758 s |
| All opening DXC wall-time union | 23.256 s | 23.133 s |
| All opening DXC summed across threads | 23.256 s | 23.625 s |
| Largest of first 24 frame intervals | 33.5 ms | 50.1 ms |

The ordinary fresh load took 45.042 s. The two warms relaunched Chrome 158.0.8127.89 with the same populated profile and native AMD RDNA 3 device. Each warm transferred 16,461 network bytes, loaded the ten installed City vehicles and validated the ordinary launch and gull readiness draws. Both served production source `d1c0706a343cef6be82ef2d7657b63ebb564c213`, whose entry digest was `bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b`. [Navigation and native environment](media/startup-beauty/d1c0706-skin/navigation.json)

The control first registered all three exact material descriptors on the normal color, normal, velocity and transport attachments. Their draw counts were 1, 4 and 1 in both openings. All 453 ordinary pipeline requests, across 423 distinct descriptors, matched. Both openings created 512 distinct first-beauty WGSL modules. The replay submitted three asynchronous pipeline requests to the application's GPU device. It issued no rendering commands. The application continued to request its own handles and submit the six ordinary draws. [Per-descriptor hashes and counts](media/startup-beauty/d1c0706-skin/skin-report.json)

### Where the compilation ran

The archived module yields an animation frame inside `WindshieldRayScene.prime()` after a geometry packing slice exceeds 18 ms. Both arms located that exact compiled call from the verified module. The first such yield started replay in the candidate. Subsequent yields and callbacks bracketed interior packing intervals. The candidate recorded 18 complete interior intervals spanning 420.2 ms. Native DXC on the three labelled GPU-service CPU workers overlapped **410.760 ms** of those intervals. All six early compiler calls ran inside the measured pre-upload windshield stage. They occupied 449.616 ms of wall time and 941.172 ms in summed worker durations. The marked intervals include JavaScript scheduling overhead and leave the first and last packing slices unmeasured. [Timing method and native trace](media/startup-beauty/d1c0706-skin/skin-report.json)

The native worker for the last pipeline finished at 8.475 s. Its JavaScript promise delivered at 9.640 s. A different skin pipeline already had a matching-label windshield request at 9.092 s, after its own promise delivered at 8.369 s. The conservative check requiring every promise before the earliest request anywhere in the family therefore failed. All three promises delivered before the measured first beauty started at 9.702 s. During the first beauty, each normal skin pipeline request had zero native shader-stage work. The earlier windshield request was matched by its label. The trace did not hash that earlier request.

Visible readiness improved by 1.281 s in this pair. Windshield preparation had already started **0.802 s earlier** before the experiment dispatched its first shader. The first beauty itself shortened by 0.595 s, then settled normally. Fourteen unrelated shadow descriptors each changed from two cache hits to one fallback compile and one hit, adding 0.295 s of measured DXC. These differences limit causal attribution for the 1.281 s headline. The measured overlap and removal of ordinary-draw compilation apply to these three descriptors, this opening and this hardware.

### Reproduction

The offline report reproduces from the compact native records. Repeating the native comparison requires the locally installed vehicle assets, the exact production release at the supplied URL, an unused output directory and exclusive foreground hardware time. The shader recipes stay in the measuring process between the registration and replay.

```powershell
python bench/transport/startup-beauty/skin-report.py docs/media/startup-beauty/d1c0706-skin
node --test bench/transport/startup-beauty/*.test.mjs
node bench/transport/startup-beauty/run.mjs http://127.0.0.1:5211 bench/results/skin-first-use-new bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b d1c0706a343cef6be82ef2d7657b63ebb564c213 plain-first skin-prewarm
```
