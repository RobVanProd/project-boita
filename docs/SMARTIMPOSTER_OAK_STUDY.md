# How often BIOTA’s oak crowns are small enough for an impostor

At 1920 × 1080, 89 of 393 ordinary live oaks enter a proposed **2–64 pixel crown** band in at least one of BIOTA’s eight registered cameras. The ordinary V3 coastal horizon has the largest opportunity, with 56 eligible trees. The detailed station oak stays above the threshold in every view that includes it. The smallest registered crown spans 29.2 pixels. The smallest on ten additional tour poses spans 26.3 pixels. A sub-two-pixel far-field renderer would have no work in these samples. [Results with ranges and eligible instance IDs](media/smartimposter-oak/result.json) · [Every intersecting tree/view pair](media/smartimposter-oak/tree-view.csv.gz)

These are intersections of projected crown envelopes with the camera frame. Buildings, terrain, nearer plants, the boat and the vehicle cabin can hide eligible trees. This is an upper bound on opportunities at the captured cameras. The source is BIOTA commit 37923598644f059a5ac98a93750ae7db873e299f. The export calls the production seed, vegetation constructor and traffic, boat and tour camera functions. The saved native V0 chase registration and the reproduced projection agree to machine precision. [Exact matrices, local geometry signatures and root transforms](media/smartimposter-oak/layout.json)

| 1080p frozen preset at time 42 | Oak envelopes intersecting the frame | Eligible for a 2–64 px trial at 50 m or farther |
| --- | ---: | ---: |
| V0 chase | 105 | 10 |
| V1 service lot | 41 | 0 |
| V2 pedestrian roadside | 169 | 33 |
| V3 coast | 145 | 56 |
| V4 boat | 0 | 0 |
| V5 cabin | 140 | 31 |
| V6 tour opening | 158 | 23 |
| V7 windshield | 126 | 10 |

The 163 eligible registered tree/view pairs have a median crown span of 53.0 pixels and median distance of 402.7 m from the camera to the crown centre. Twenty of the 89 candidate trees meet the chosen band on every registered camera where their crowns enter the frame. The other 69 need a view-dependent handoff. For a first test, oak-173 at (−121.36, 8.00, −181.77) spans 38.8 px in V3 and stays in-band wherever sampled by the eight presets. Oak-76 at (−183.89, 9.05, −196.50) spans 48.0 px in V3 and leaves the band in another registered view. Both are existing placements. The threshold is an experimental choice. Using a 32 px ceiling admits 1 distinct oak across registered cameras, 48 px admits 30, 96 px admits 203 and 128 px admits 247.

## Do the lower sides of the crowns matter?

All 163 eligible registered camera positions look up at the crown from just below its local equator. Camera elevation relative to the crown ranges from −3.55° to −0.12°. The ten additional V6 poses, sampled every six seconds from 6 to 60 seconds, add 323 eligible tree/view pairs. Their elevations span −2.90° through +15.32°. The same group of trees looks different as the tour rises over the shoreline.

We compared three fixed 144-direction Fibonacci layouts against those camera directions. An upper hemisphere gives a 90th-percentile nearest-angle error of 10.71° on the registered cameras and 9.32° on the tour holdouts. Extending the grid to a lower rim at −20.5° gives 7.49° and 7.77°. A full sphere gives 9.25° and 9.27°. These are proposed sampling layouts. They do not reproduce SmartImposter’s actual depth-march shader. [Per-camera angular errors](media/smartimposter-oak/result.json)

A CPU raster control used the original production leaf-card triangles, texture UVs, bilinearly filtered source alpha and the scene’s 0.28 cutout. Eight-by-eight subpixel coverage was resolved independently at each target pixel. Six fully framed trees were selected by proximity to 36, 48 and 60 px in V3 and the 48-second tour view. The first column shows the exact camera direction. Each other column substitutes the nearest atlas direction, preserving physical scale and crown centre. Fractional silhouette overlap equals the sum of per-pixel minimum coverage divided by the sum of maximum coverage.

![Six isolated oak crown masks from their exact viewing directions and the nearest upper hemisphere, lower-rim and full-sphere directions. Labels give fractional mask overlap.](media/smartimposter-oak/coverage-labelled.png)

The lower-rim grid gave median overlap **0.834**, compared with 0.811 for the upper hemisphere and 0.783 for the sphere. Individual results cross over. On the upper grid, the 59.8 px tour oak retains near-original total coverage while its overlap drops to **0.690**. A similar area alone can conceal movement of individual branch gaps. The CPU mask strips out background, wind, wood, lighting, shadow, texture mip selection, perspective and occlusion by other objects to isolate the angular effect. It uses one nearest view with no parallax correction. [Individual mask scores](media/smartimposter-oak/coverage.json)

The next discriminating render would compare a depth-aware, relightable atlas against the original mesh for oak-173 and oak-76, including actual scene depth and projected area. A slow orbit and threshold crossing should expose gaps that move or pop. The native comparison should retain the original weather, shadows, motion vectors and camera. GPU frame times, visual savings and branch stability remain unmeasured here. The upstream source and benchmark report describe its depth-aware middle-distance technique. [SmartImposter at the reviewed commit](https://github.com/SamG-Coder/SmartImposter-WebGPU/tree/a7097fd7947a1d15a3873a9575be92decb92c033#how-it-works-by-distance)

## Reproduction

Extract the [study programs](media/smartimposter-oak/study-source.zip) into `bench/results/smartimposter` in a detached BIOTA `3792359` checkout with the ordinary Node dependencies. Python requires NumPy, SciPy and Pillow. All rendering here runs on the CPU. The source oak crown is a project-generated sprig mesh, distinct from the four CC0 Island Tree instances.

```powershell
$study = 'bench/results/smartimposter'
node --import tsx "$study/export.mjs"
python "$study/measure.py"
node "$study/coverage.mjs"
python "$study/sheet.py"
```

The projection forms a convex hull from each of four original leaf geometries, transforms it by every actual instance matrix, clips to each camera’s near/far range, and checks frame intersection on the projected hull polygon. Crown size is the maximum of its full projected width and height, before clipping to the sides of the viewport. This prevents an enormous tree barely entering the frame from being classified as a distant two-pixel tree. The detailed V2 oak intersects the near plane, so only its viewport-clipped dimensions describe the visible region. Angular evaluation uses the camera-to-crown vector in the locally scaled tree frame. Trials measure rest geometry. Branch self-occlusion appears in the union of alpha-covered samples, whereas lighting, wind deformation and public browser performance require a separate test.

The constructor groups canopy placements in 256 m strips, with a 128 m origin offset. The experiment enumerates instantiated production meshes directly.

The follow-up native trial is documented separately. [Depth-aware leaf atlas with registered motion and scene-depth controls](SMARTIMPOSTER_DEPTH_TRIAL.md)
