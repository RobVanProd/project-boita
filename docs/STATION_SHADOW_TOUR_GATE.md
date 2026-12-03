# Full coastal tour gate for stable shadow names

The stable-name renderer stays in the isolated study. Production returns to the previous renderer after both stable-name series failed their warmed full-route gate. The loading improvement and the exact registered shadow results remain reproducible. [Shadow and loading study](STATION_SHADOW_CASTERS.md)

All nine recordings use the ordinary V6 wet route, Chrome 158 foreground, native 1920 × 1080 High and the RX 7800 XT with the production fleet. Each series starts with a fresh process. Both warmed runs rewind the same route in that process. The desktop first ran the stable-name bundle, then the previous renderer, then a fresh confirmation of the stable-name bundle. All three empty-page p95 intervals were 16.8 ms. The fixed 0.2 ms timer allowance applies to the 33.3 ms p95, 50 ms p99 and equivalent 30 fps ten-second mean-interval limits. [Prior raw summary](media/coastal-shadow-tour-study/prior/timing.json) · [Stable-name first series](media/coastal-shadow-tour-study/stable-first/timing.json) · [Stable-name confirmation](media/coastal-shadow-tour-study/stable-repeat/timing.json)

| Renderer series | Traversal and raw evidence | Average fps | Slowest ten seconds, fps | p95 ms | p99 ms | Maximum ms | Pacing gate |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Stable names, first series | [First playable](media/coastal-shadow-tour-study/stable-first/tour-first.json.gz) | 41.11 | 29.85 | 33.4 | 50.0 | 50.1 | Pass |
|  | [Warm 1](media/coastal-shadow-tour-study/stable-first/tour-warm-1.json.gz) | 36.35 | 24.16 | 49.9 | 50.1 | 66.9 | Fail |
|  | [Warm 2](media/coastal-shadow-tour-study/stable-first/tour-warm-2.json.gz) | 27.24 | 13.28 | 83.3 | 83.4 | 100.0 | Fail |
| Prior renderer | [First playable](media/coastal-shadow-tour-study/prior/tour-first.json.gz) | 42.11 | 32.10 | 33.4 | 33.5 | 83.3 | Pass |
|  | [Warm 1](media/coastal-shadow-tour-study/prior/tour-warm-1.json.gz) | 42.35 | 31.35 | 33.4 | 33.5 | 50.1 | Pass |
|  | [Warm 2](media/coastal-shadow-tour-study/prior/tour-warm-2.json.gz) | 42.65 | 32.64 | 33.4 | 33.4 | 50.1 | Pass |
| Stable names, confirmation | [First playable](media/coastal-shadow-tour-study/stable-repeat/tour-first.json.gz) | 41.46 | 30.50 | 33.4 | 33.5 | 83.5 | Pass |
|  | [Warm 1](media/coastal-shadow-tour-study/stable-repeat/tour-warm-1.json.gz) | 39.57 | 29.70 | 33.4 | 50.0 | 66.9 | Fail |
|  | [Warm 2](media/coastal-shadow-tour-study/stable-repeat/tour-warm-2.json.gz) | 39.67 | 29.00 | 33.4 | 50.0 | 50.1 | Fail |

The earlier renderer met the allowance in all 6,621 complete windows. The first stable-name series had 258 and 570 warmed windows below the allowed cadence. The confirmation had 39 and 348. The severe initial 83.3 ms warmed p95 did not recur, while both warmed gates still failed in the confirmation. CPU submission p95 rose from 32.5 to 73.3 ms across the first stable-name series. The ordinary captures identify the warm slowdown on this checkout and desktop. Its renderer or driver mechanism remains open. [Prior rolling windows](media/coastal-shadow-tour-study/prior/rolling-10s.csv.gz) · [First stable-name rolling windows](media/coastal-shadow-tour-study/stable-first/rolling-10s.csv.gz) · [Confirmation rolling windows](media/coastal-shadow-tour-study/stable-repeat/rolling-10s.csv.gz)

The ordinary source restored in production matches `d1c0706` across `src`, `public` and `assets`. The tested change remains in Git at `b8960cf`. The next scoped performance candidate targets a separately identified geometry attribute identity mismatch. [Next geometry pilot](STATION_SHADOW_GEOMETRY_PILOT.md)

## Reproduce

Run `node bench/transport/foreground-tour.mjs URL OUTPUT BUNDLE_SHA256` for each arm in the documented order. Expected app entry SHA-256 is `b56dda425bfb603dbddef944f95e6053f893924a55b5262b32662e7995e667ae` for stable names and `bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b` for the prior renderer. Use `python bench/transport/foreground-tour-report.py OUTPUT REPORT` to score each raw series and the rolling windows.
