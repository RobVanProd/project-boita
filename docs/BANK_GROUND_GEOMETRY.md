# Why the broad bank still looks flat

**Two grass geometry trials improved individual plants. Both fell short of improving the whole bank enough to ship.** In the standing view, the revised grass folds outward from shared crowns. In the elevated view, the open areas between colonies still dominate. The comparisons below use the wet bank and noon workshop cameras from the ordinary `a19b48d` street.

![Three builds at the same wet standing camera, with the same foreground crop at native pixel scale and the noon aerial camera below](media/bank-geometry/holdouts.jpg)

## Where the ground shows through

Each sample covers one square metre. Six fixed rays through the lower part of the standing view and three through the visible bank in the aerial view locate those squares on the actual terrain. A 96 × 96 top-down raster counts the area covered by triangles from seven low vegetation groups. Leaves that overlap count once. Texture opacity, tree crowns, fallen litter and shadows are outside this area measurement.

| Ordinary street | Projected low-plant cover | Ground relief after subtracting local slope |
| --- | --- | --- |
| Six standing squares | 2.66–18.48% | 0.20–1.87 mm RMS |
| Three aerial squares | 1.58%, 0.00%, 0.25% | 0.97 mm, 1.39 mm, effectively 0 mm RMS |

Each relief measurement uses 289 independent vertical rays against the terrain triangles and a least-squares plane through their intersections. The last aerial square lies on one triangle. The soil and litter scans show finer structure through their color, normals and roughness. Most of the sampled area has very little geometry to produce depth or parallax. The earlier photographic establishment trial on `0e67e2f` also left the middle aerial square at 0.00% and the last at 0.40%.

The grass origins themselves sit on the ground. All 164,863 tested instance origins in the ordinary street agreed with independent terrain raycasts to within 0.002 mm. That includes 6,062 in the standing-bank region and all 35,978 bank runners.

## What changed in each trial

**Connected stems.** The ordinary placement scatters each piece within its colony, leaving a median gap of 158.2 mm between a stem tip and the nearest other root. Only 29 of the 35,978 tips approach another root within 5 mm. Joining nearby pieces into branches and fitting each segment to its two ground contacts reduced the median gap to 2.19 mm. Now 25,607 tips meet the 5 mm threshold. The largest vertical tip-to-ground separation fell from 22.1 to 3.25 mm. Both versions have 791,516 authored runner triangles. The difference is subtle at the standing camera, particularly in the foreground squares that contain few runners.

**Basal crowns.** Several of those thinly covered squares contain primarily meadow grass. The ordinary mesh has six erect leaves with separate bases. The trial groups them into two crowns, each with a young upright leaf and two outward-bending leaves. Median nearest-base distance fell from 69.2 to 9.3 mm. Each mesh kept its original 18 triangles, six blade widths, lengths, material and planting positions. Projected cover in the six standing squares reached 3.96–20.18%. Local silhouettes improved, but the middle aerial square still contained no low plant geometry.

| Build | Wet standing draws | Wet standing triangles | Noon elevated draws | Noon elevated triangles |
| --- | ---: | ---: | ---: | ---: |
| Ordinary street | 1,071 | 23,272,676 | 1,386 | 24,716,863 |
| Connected stems | 1,071 | 23,272,698 | 1,386 | 24,716,775 |
| Basal crowns | 1,074 | 22,870,484 | 1,391 | 24,705,613 |

These renderer counters include scene passes and view-dependent culling. They do not establish frame time. All six captures ran the high WebGPU profile at native 1920 × 1080 on AMD RDNA 3, at scene time 42. The comparisons verify camera and projection matrices, sky, sun, wind, surface wetness, tone mapping and exposure. The wider foliage and ground realism criteria remain open. [Per-square coverage, camera registrations, geometry census and frame hashes](media/bank-geometry/measurements.json)

## Reproduction

Compare separate worktrees of production revision `a19b48db1658acc425d250a2ed07782da2405a7d`. Apply one archived patch per trial with `git apply`. The standing and aerial capture names are `bank` and `workshop`. Run the census with `node --import tsx bench/transport/bank-geometry/census.mjs WORKTREE OUTPUT.json`. The image assembly script takes a directory containing the three native capture folders `baseline-native`, `runner-native` and `tufts-native`. [Connected-stem trial](../bench/transport/bank-geometry/connected-stems.patch) · [Basal-crown trial](../bench/transport/bank-geometry/basal-crowns.patch) · [Geometry census](../bench/transport/bank-geometry/census.mjs) · [Native capture](../bench/transport/holdout-capture.mjs) · [Image comparison](../bench/transport/bank-geometry/compare.py)
