# Ordinary pacing registration for street-shadow attribute reuse

This comparison tests whether eliminating 64,285 redundant geometry-list rebuilds changes delivered frame pacing in the ordinary renderer. The measured shadow result used a smaller beauty viewport. This registration requires native 1920×1080 High, device pixel ratio 1, AMD RDNA 3 WebGPU, a focused foreground Chrome process, the installed fleet, wet weather and the original cameras. [Geometry and depth evidence](STATION_SHADOW_GEOMETRY_PILOT.md) · [Standing performance contract](BIOTA_STANDING_GOAL.md)

Both arms use clean source `d1c0706a343cef6be82ef2d7657b63ebb564c213`. Stock on port 5211 serves `bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b`. The private pilot on port 5215 serves `04da299c85d93f524b95edd21a632ad664b6e9cb1ebb34403997bf39d7e0b33d`. Verify the release and module for every capture. Use the stock V2 station first, then the pilot V2 station. Reverse the order for V6 with the pilot followed by stock. Each arm/route gets its own fresh browser process. Perform all four captures even if an earlier pacing threshold fails, subject to the system-commit guard and continued access to the native hardware. There is no shader tracing, timed readback, artificial settling draw or marker switching in these four captures.

| Route | Registered runs | Passing measures |
| --- | --- | --- |
| V2 focused station | First playable plus three warmed traversals, 120 poses and 119 callback intervals each | Each traversal must meet the interval p95 and p99 limits. Each must reproduce all 120 archived camera/fleet/detail fingerprints. |
| V6 ordinary coast | First playable plus two warmed traversals, each at least 60 seconds | Each traversal must meet both percentile limits and the mean-interval floor in every complete 10-second window. |

The release thresholds are 33.3 ms p95 and 50 ms p99 with the existing 0.2 ms presentation allowance. Report both literal and tolerance-adjusted results for each run. Every complete V6 window starts at a callback and ends at the first callback at least ten seconds later. Its mean interval must be at most 1000/30 ms plus 0.2 ms. Report exact lower-tail window fps, the number of failing windows, time span and the heavy 35–55 second segment. Never average passing and failing traversals together. The short station replay has no ten-second windows. A first-use interval above 100 ms requires attribution; an unexplained or application-caused excursion holds the release. Preserve every interval above 50 ms, full foreground controls and the delay between readiness and the first callback where recorded.

Report CPU update plus render submission separately for each station traversal, including p50, p95 and how many pose submissions exceed 1000/30 ms. Pair stock and pilot by traversal and compare the entire pose range, the moving pre-cabin segment 45–111, and the first and warm results separately. These are CPU wall times per submitted pose. A decrease in this metric can support the allocation mechanism even if the delivered intervals miss the release target. It cannot establish GPU execution time or close a failed pacing gate. Do not infer a renderer speedup from a single small difference within the observed repeat spread.

Hold the candidate if any required station or coastal pacing gate fails. A candidate-only miss against a passing contemporary control is evidence of a regression. If both fail, retain the failing receipts and report that neither met the absolute target. If every gate passes but paired CPU submission and delivery show no repeatable improvement, retain the allocation result without claiming a frame-time gain. Reject an invalid recording if it loses focus, drops telemetry or pose witnesses, changes source/quality/asset selection, overlaps another heavy job, or triggers the 1 GiB guard. Keep the affected attempt and its failure reason. [Three-run coastal scorer](../bench/transport/rolling-route.py) · [Prior warmed regression](STATION_SHADOW_TOUR_GATE.md)

## Capture

The adapter uses immutable Git blobs for the ordinary recorders. The station blob is `4b497d5b223f66277239bbb50503422982f159c7`; the coast blob is `461847c652006b6ac8b3fbee538fd9f7fef5c285`. Its only station substitutions are absolute module/data paths needed by the temporary file. The coast body is identical to the archived recorder. Time both settings on the same workstation with its native lane reserved. [Adapter](../bench/transport/station-geometry-pace.mjs) · [Established report writer](../bench/transport/foreground-tour-report.py)

```powershell
$run='bench/results/d1c-station-geometry-pacing'
New-Item -Type Directory -Force -Path $run | Out-Null
foreach ($item in 'stock/station','pilot/station','pilot/coast','stock/coast') {
  $arm,$route=$item.Split('/')
  $env:BIOTA_COMMIT_RECEIPT="$run/$arm-$route-memory.json"
  node --import ./bench/transport/station-commit-guard.mjs bench/transport/station-geometry-pace.mjs $arm $route "$run/$item"
  if ($LASTEXITCODE) { throw "Incomplete capture for $item" }
}
foreach ($arm in 'stock','pilot') {
  python bench/transport/foreground-tour-report.py "$run/$arm/coast" "$run/$arm/report" --station "$run/$arm/station/pace-foreground.json"
}
```

## Initial station attempt

The ordinary stock 1080p station completed four traversals and reproduced all 480 archived pose witnesses. Its empty-page p95 was 16.8 ms. The ready-to-sampler delay was 116.6 ms and the first traversal's longest delivered interval was also 116.6 ms, at pose 116. Those are separate measurements. This opening missed the p95 and p99 limits. All three warmed traversals also missed at least the p95 limit. [Native stock receipt](media/coastal-d1c0706/station-shadow-geometry/stock-pace.json.gz) · [Station statistics](media/coastal-d1c0706/station-shadow-geometry/ordinary-station.json)

| Traversal | Mean fps | p95 ms | p99 ms | Peak ms | CPU update + submission p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| First playable | 23.64 | 66.7 | 83.4 | 116.6 | 54.3 |
| Warm 1 | 25.23 | 50.1 | 66.5 | 66.8 | 47.2 |
| Warm 2 | 25.87 | 50.1 | 50.2 | 50.2 | 46.4 |
| Warm 3 | 25.68 | 50.1 | 50.2 | 50.2 | 45.9 |

Stock started with 6.68 GiB of available system commit and bottomed at 2.08 GiB. The fresh pilot process then started with 7.93 GiB and reached readiness. During the station capture the system had 989,462,528 bytes (0.92 GiB) remaining, triggering the 1 GiB guard. The recorder writes its pacing receipt only after all four traversals. This attempt produced no completed pilot pacing receipt or paired CPU delta. The memory samples describe the whole workstation and cannot isolate the renderer's own peak allocation. The full V6 series remains unmeasured for this candidate. [Stock memory](media/coastal-d1c0706/station-shadow-geometry/stock-station-pace-memory.json) · [Pilot memory](media/coastal-d1c0706/station-shadow-geometry/pilot-station-pace-memory.json) · [Replayable station scorer](../bench/transport/station-geometry-pace-compare.py)
