# Street shadow geometry cache pilot

The installed Three 0.181.2 renderer records `attribute.version` in `RenderObject.getAttributes()` and compares that recorded value with `attribute.id` in `needsGeometryUpdate`. A new ordinary buffer generally has version zero and a nonzero, immutable ID. A stationary mesh then calls `setGeometry` again on lookup. The next `getAttributes` allocates an attribute array, an ID table, a Set and a new vertex-buffer array for the same inputs. Both operations appear in the actual b8960cf production entry, SHA-256 `b56dda425bfb603dbddef944f95e6053f893924a55b5262b32662e7995e667ae`. The stock WebGPU module has normalized SHA-256 `89e9e9dbc747c9801c4c1fe329cc8cdc008038a69447ed206923ac1f6c665686`. The d1c0706 and b8960cf runtimes use the same Three lockfile and street-shadow camera setup.

The private Vite pilot compares each previously bound ordinary BufferAttribute with the current object and the previously observed upload version. Either change rebuilds the list. A geometry-object swap still takes Three's earlier invalidation branch. The pilot applies only to marked cameras from the three-cascade street sun, a WebGPU backend and a shadow override material. A node-provided or interleaved input anywhere in a draw delegates the entire check to Three. The cabin projection, beauty pass and other cameras retain their existing checks. [Private transform](../bench/transport/station-geometry-pilot.mjs)

The original renderer still runs per-object and material callbacks, clipping, node and binding refresh, culling, ordinary pipeline selection and every required geometry update. In particular, `Geometries.updateForRender` still visits the currently bound attributes. `Attributes.update` uploads a version change or DynamicDrawUsage data according to its original per-render-call rules. Retaining the attribute array does not retain a snapshot of its contents. Node, interleaved and mixed cases need a separate study if their native contribution warrants it.

## CPU result

Tests on Three's actual RenderObject, BufferGeometry, Geometries and Attributes classes reproduce the redundant rebuild for an unchanged ordinary attribute. The candidate retains the original array. Both arms issue one buffer creation and three data updates in a sequence containing an in-place version change and two frames of dynamic data. Replacing a buffer with a different buffer of the same version, replacing the geometry, removal, disposal and changing a node-provided buffer all kept the expected behavior. The private transform checks its whole Three input before patching. [Tests](../bench/transport/station-geometry-pilot.test.mjs)

The native station study found 55,540 complete draw-state matches and ordinary stage timings of 1.23 ms for object lookup and 1.65 ms for geometry update across all three cascades. Both stages contain other required work. The previous trace did not count attribute-list allocations. It cannot establish how many objects qualify or assign these 2.88 ms to rebuilding lists. The 2.21 ms of hit-weighted backend encoding is a separate scope and remains intact in this pilot. No native pacing improvement has yet been measured. [Previous matched study](STATION_SHADOW_REUSE_STUDY.md)

## Matched native test

Use duplicate clean working copies of the selected runtime source, the same installed private assets and pinned package tree. Build the control with its ordinary Vite configuration. Invoke the following candidate-only config with the identical clean runtime checkout as the current directory. The config can live in the independent study checkout. Both source anchors must match. The output goes to `bench/results/station-geometry-pilot/site`.

```sh
node --test bench/transport/station-geometry-pilot.test.mjs bench/transport/station-shadow-work.test.mjs
node ./node_modules/vite/bin/vite.js build --config /path/to/study/bench/transport/station-geometry-config.mjs
```

Record the served source SHA and JavaScript SHA-256 separately for each page. Run the same read-only recorder once on each port. It counts the actual calls to setGeometry and fresh attribute-list construction, including how many list constructions used exclusively ordinary geometry inputs. Its probe restores the renderer methods after capture. Poses 0–44 settle the opening; the count comparison uses moving poses 45–111. All 120 pose witnesses and all per-cascade backend draw counts must match the archived control.

```sh
node bench/transport/station-shadow-work-trial.mjs CONTROL_URL CONTROL_OUT geometry SOURCE_SHA CONTROL_BUNDLE_SHA
node bench/transport/station-shadow-work-trial.mjs CANDIDATE_URL CANDIDATE_OUT geometry SOURCE_SHA CANDIDATE_BUNDLE_SHA
```

An effective correction should remove repeated ordinary-input list construction while retaining the same draws, dynamic writes, nine full depth images, final beauty and moving silhouettes. Check all four shadows, including the separate cabin projection. Compare instrumented stage costs separately if useful. Use fresh, uninstrumented foreground station traversals for first and warm p50/p95/p99, and check the full wet route before any release decision. The pilot is independent of both the command-bundle proposal and the stable instance-buffer naming trial.

### First workstation capture

The stock d1c0706 page began its ordinary 1080p opening at 19:10:06 UTC on December 3, 2026 with 7.08 GiB of available Windows commit. The guard sampled once per second. Its minimum was 913,186,816 bytes (0.85 GiB), below the 1 GiB floor. It closed its Playwright browser by 19:10:39 UTC while the recorder was still waiting for runtime readiness. No station poses or allocation counts were captured. The candidate remained queued. The receipt covers 31 Windows system-counter samples. [Guard receipt](media/coastal-d1c0706/station-shadow-geometry/control-first-start-commit.json)

To repeat either arm on the prepared workstation, use a distinct output file and directory. These are the byte-verified stock and trial entries built from the same clean d1c0706 source. Run them serially once sufficient headroom and the hardware slot are available. The checked-in guard also closes its own browser if the counter stops reporting.

```powershell
$run='bench/results/d1c-station-geometry-retry'
New-Item -ItemType Directory -Force -Path $run | Out-Null
$source='d1c0706a343cef6be82ef2d7657b63ebb564c213'
$env:BIOTA_COMMIT_RECEIPT="$run/control-memory.json"
node --import ./bench/transport/station-commit-guard.mjs bench/transport/station-shadow-work-trial.mjs http://127.0.0.1:5211 "$run/control" geometry $source bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b
if ($LASTEXITCODE -ne 0) { throw 'Stock capture incomplete' }
$env:BIOTA_COMMIT_RECEIPT="$run/candidate-memory.json"
node --import ./bench/transport/station-commit-guard.mjs bench/transport/station-shadow-work-trial.mjs http://127.0.0.1:5215 "$run/candidate" geometry $source 04da299c85d93f524b95edd21a632ad664b6e9cb1ebb34403997bf39d7e0b33d
```
