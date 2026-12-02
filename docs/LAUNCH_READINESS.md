# Preparing the coastal launch before the street opens

The wet station replay exposed a hitch when the moving camera first brought the launch deck, glazing and skipper into the frustum. These parts required four new WebGPU pipelines during the previous [station submission trace](STATION_SUBMISSIONS.md). Scene startup now includes the launch in its first ordinary draw, using the selected profile, camera, lighting, active render targets and original materials. The nine visible launch meshes in the wet fixture receive a temporary exemption from frustum culling. Hidden parts retain their visibility. The renderer restores the original mesh flags as the draw returns, requests a temporal-history reseed and completes the usual startup validation and WebGPU queue drain before publishing readiness.

## Foreground station evidence

![The ordinary startup has a 283 ms frame when the launch enters view. Preparing it moves this work into the loading screen.](media/launch-readiness/first-traversal.png)

| Startup on the complete street | Validated first draw | First traversal p99 | First traversal maximum | Three warmed traversals |
| --- | ---: | ---: | ---: | ---: |
| Control, first run | 36.405 s | 183.4 ms | 283.3 ms | 31.2–32.3 fps |
| Launch prepared, first run | 33.853 s | 50.2 ms | 50.2 ms | 30.5–31.2 fps |
| Control, second run | 32.946 s | 183.2 ms | 299.9 ms | 31.0–32.2 fps |
| Launch prepared, second run | 39.886 s | 50.1 ms | 50.1 ms | 29.9–30.3 fps |

Both controls stalled at frame 73. The corresponding prepared frames took 33.1 and 50.0 ms. All prepared first-traversal intervals were at most 50.2 ms. The warm rates still cross the 30 fps budget. The four first-draw durations cover CPU submission, driver work, queue completion and validation while the loading screen is visible. The prepared-minus-control difference was −2.552 s in the first pair and +6.940 s in the second, averaging +2.194 s across the pairs. Cold startup varied enough to prevent a precise estimate of the production overhead.

A separate experiment on the previous bundle timed the same additional draw after scene readiness. Its ordinary draw and queue drain took 2.904 s. Including the nine launch meshes took 3.616 s, an observed increment of **0.713 s**. The production implementation folds the launch into the required first draw, so the extra-draw timing describes a different placement of the same work.

Each process opened a 1920 × 1080 foreground Chrome window with hardware WebGPU on the AMD RDNA 3 adapter. All runs used the complete locally incorporated City fleet, including the near-detail pickup panels. The station was wet, quality was high and display scale was 1. After 64 draws at the opening pose, the runner measured the first 120-frame traversal and three repeated traversals. The eye, vehicle transforms and selected panel detail matched across all 480 state samples in every run. The renderer exposed its ordinary production first draw through a Performance Timeline measure. The matched control retained the traversal of the launch object, the first draw, history reset and startup validation. Its culling exemption list was empty.

The primary comparison used `92fc313` with only the launch changes, frozen lighting inputs and the released oak. The separately labelled extra-draw replay used the earlier local release bundle. Bundle fingerprints, the adapter, focus state and camera/vehicle state checks accompany the [conditions](media/launch-readiness/conditions.json) and [per-frame intervals](media/launch-readiness/intervals.csv). Timing is specific to this workstation and foreground mode. Mobile and compatibility profiles share the startup path. This study measured the high WebGPU profile.

## Reproduction

Build both variants from the same checkout with the local City fleet present. Each preview serves a distinct output directory. The default `dist` directory stays available for other captures.

```powershell
node node_modules/vite/bin/vite.js build --outDir bench/results/launch-readiness/build-prepared
node bench/transport/launch-control-build.mjs
```

Serve each build in its own terminal on loopback.

```powershell
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5235 --strictPort --outDir bench/results/launch-readiness/build-prepared
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5236 --strictPort --outDir bench/results/launch-readiness/build-control
```

Run `node bench/transport/submission-study.mjs http://127.0.0.1:5235 bench/results/launch-readiness/prepared pace foreground ordinary`, then use port `5236` and output `startup-control`. Repeat this pair in fresh processes with the `-repeat` suffix. For the extra-draw control on the previous release, run its preview with variants `ordinary`, `prepare-control` and `prepare-launch` and output folder names `baseline`, `control` and `trial`. Generate the published comparison with `python bench/transport/launch-report.py bench/results/launch-readiness docs/media/launch-readiness`.
