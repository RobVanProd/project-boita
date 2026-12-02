# Preserving moving leaf edges

The production oak's photographed sprigs contain gaps smaller than a display pixel. When a different part of a leaf crosses that pixel on the next antialiasing sample, its depth can change from the leaf to the distant sky. The previous resolve discarded the history of many such pixels. Its light-dependent blend weights also made a light leaf accumulate differently from a dark one.

The production resolve retains the preceding frame's motion attachment. It measures the relative foreground and background motion in output pixels at a reprojected sample. A moving occluder that exposes stationary pavement invalidates the old colour. A stable depth edge whose motions agree within 0.75 pixels can accumulate fractional coverage with linear weights. The existing 3 Ã— 3 neighbourhood constrains the history colour. High uses one additional RGBA16F attachment, 15.82 MiB at 1920 Ã— 1080. The other profiles use FXAA. [Exact source patch from the integrated bench](media/oak-gate/matte/edge-motion/resolve.patch)

## Static leaf coverage

Both matte polarities use the frozen geometry, wind, camera and exposure in each of four directions. Against the two-seed Cycles leaf-emission reference, the earlier fitted production resolve lost up to 7.31 percentage points. The corrected endpoint is within 0.77 points in every registered rectangle across both polarities. Averaging the distinct temporal phases keeps the worst absolute error below 0.78 points. Individual silhouettes still differ from Cycles. The lowest single-endpoint soft intersection-over-union is 0.808 at the front-left boundary. [Original study](OAK_TRANSPORT_GATE.md) Â· [Camera, wind and geometry hashes](media/oak-gate/matte/edge-motion/registration.json) Â· [Forward endpoint](media/oak-gate/matte/edge-motion/forward-resolved.csv) Â· [Reverse endpoint](media/oak-gate/matte/edge-motion/inverse-resolved.csv) Â· [Forward cycle](media/oak-gate/matte/edge-motion/forward-resolved-cycle.csv) Â· [Reverse cycle](media/oak-gate/matte/edge-motion/inverse-resolved-cycle.csv)

![Front and quarter oak occupancy compared against Cycles](media/oak-gate/matte/edge-motion/registered-crowns.png)

## Native motion and the night chase

Both 1920 Ã— 1080 crown sequences contain all 120 registered poses with identical wind and camera transforms. During the first two seconds, wind moves the leaves while the camera stands still. The proportion of upper-crown pixels changing by more than 32 of 255 display levels per frame dropped from 1.36% to 0.28%. During the orbit it rose from 23.90% to 25.17%, while mean absolute frame change moved from 28.79 to 28.69 levels. These values include the real motion of the crown across the image. The capture runs on a fixed simulation clock and is used to inspect image stability. [Native moving crown](media/oak-gate/matte/edge-motion/crown-orbit.webm) Â· [All motion summaries](media/oak-gate/matte/edge-motion/replay.json)

The full night chase holds the vehicle, simulation and camera at matching endpoints. Its largest positive pavement-row residual under the moving bumper is 0.003000 scene-linear luminance, both during continuous motion and after the registered cut. The declared moving limit is 0.005. At the held endpoint the maximum is 0.01090, compared with 0.00975 in the archived corrected chase. The archived comparison predates further scene changes, and the receipt includes the individual source-stage hashes. [Moving, held and cut measurements](media/oak-gate/matte/edge-motion/night.json)

## Production profile and display transitions

On the clean integrated candidate, the actual GPU textures alternated on every High draw at 900 × 510, 1280 × 720 and 641 × 361. Both allocations adopted the new dimensions. Selecting Inspection through the environment menu reloaded the production scene with FXAA. Selecting High again restored two correctly sized velocity targets at 900 × 510. Native GPU validation completed at every step. An earlier test forced an in-process profile switch through the internal pipeline object and triggered a four-to-one-colour-attachment validation error. The application menu uses a full reload. The full release still needs the three ordinary 60-second tours and scene-wide review. [Native dimensions and consecutive attachment IDs](media/oak-gate/matte/edge-motion/production-resize.json)

## Paired foreground frame times

Two warmed 240-pose traversals of the heavy 34–42 s tour section ran at native 1920 × 1080 with the full installed fleet. The previous resolve reached 32.22 fps on both runs. The new resolve reached 32.89 fps on both. All four runs had a 33.4 ms p95 frame interval. Median CPU submission was 28.2 and 27.9 ms with the previous resolve, and 27.8 and 27.5 ms with the new one. These runs supported integrating the change in the ordinary High profile. The scene-wide performance gate includes first control, loading and the full route. [Hardware comparison and raw intervals](INTERACTIVE_PERFORMANCE.md)

The stock and linear-weight experiments used the frozen source named in the original [transport study](OAK_TRANSPORT_GATE.md). The current study uses the normal production resolve with both experimental build flags cleared.
