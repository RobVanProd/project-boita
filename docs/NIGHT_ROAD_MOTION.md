# Night chase pavement study

The baseline real-time recording contains several copies of the hero's lower bumper on the road. The night preset has a small wetness value, but the traffic mirror only submits for the `wet` weather preset. The chase test begins at 42 s at 1920 × 1080 High using the local fleet. It samples the ordinary animation callback with 1/30 s simulation increments, without changing exposure, transforms, culling or optics. The recorded holdout crop occupies pixels (680, 700) through (1251, 945). [Original six-second capture and crops](COASTAL_REVIEW.md)

## Registered experiments

1. Save the canvas and the linear main color, composed lighting, and resolved temporal textures from one draw while moving. Use the same camera and simulation instant held still to inspect spatial structures. Match per-frame camera matrices and simulation time across builds. This separates a stale scene attachment, a composition error, temporal history, and a recording artifact.
2. If the first faulty stage is the temporal resolve, compare normal history, a single seeded reference at the matched endpoint, the raw velocity and the current color. If the first faulty stage is the main color, test raster/attachment state and material output there. Retain the failing inputs and compare moving and stationary vehicle boundaries.
3. Repeat the diagnosed change under night, noon, and wet conditions, with the ordinary chase and a cut into the chase. Check the fixed daytime street, the direct night light pool, road reflectance, and foliage visibility. Hardware time and the motion capture are separate runs. A change that merely weakens the lights, blurs the pavement, or suppresses temporal accumulation throughout the image fails this study.

## What produced the contours

![Same moving and held night chase with the previous resolve and depth-validated history](media/night-road/chase-comparison.jpg)

The direct canvas capture reproduced the recorded defect. The moving road contained clean material and lighting detail in the main and composed buffers. The copies first appeared in the temporal resolve. The car stays nearly fixed in chase-camera pixels while pavement below the sill moves 17–26 pixels per frame. When the bumper uncovers the road, the previous pixel on its reprojected path can contain the bright sill. Reusing that color on the newly visible pavement carries the contour into later frames.

The change checks the stored depth along the reprojected ray inside the existing resolve. If the current surface moves consistently with stationary world geometry and the previous depth lies in front of it, the current sample starts a fresh history for that pixel. The filtered result still accumulates on visible surfaces. The test allows 1.75 pixels of jitter and reconstruction tolerance and 2.5 cm or 0.3% of eye depth for depth uncertainty. These are implementation tolerances.

The crop covers 340 × 92 pavement pixels below the bumper. To quantify a bright sill trace, we average the resolved-minus-current linear luminance horizontally on each row and take the highest positive row. At the moving endpoint it fell from **0.05658 to 0.00300**, a 94.7% reduction. After a camera cut into the chase, it fell from **0.05725 to 0.00300**. This row statistic describes the observed trace. It does not measure frame rate or the remaining error of every material. The main color, pre-resolve lighting, and velocity buffers matched byte-for-byte for all six comparisons. The receipt includes the exact GPU attachment hashes, camera matrices, fleet variants and simulation samples. [Matched receipt](media/night-road/chase-receipt.json)

Run `node bench/transport/night-road-motion.mjs URL OUTPUT MODULE_SHA night` against each production preview. Generate the stage inspection with `python bench/transport/night-road-score.py OUTPUT REVIEW` and the registered A/B with `python bench/transport/night-road-compare.py PREVIOUS CURRENT PUBLISHED`. The native linear buffers stay in the local capture folder.

## Motion under four weather settings

![Registered moving pavement crops under night, wet, noon and dusk lighting](media/night-road/weather-chase.jpg)

Sixteen frame pairs matched the camera and projection matrices to within 4 × 10⁻¹² and used the same simulation times and vehicle detail. They include a cut from V2 into the chase and moving samples at 42.5, 43.5 and 44.5 seconds. The new night crops and the ordinary six-second recording show the road emerging behind the sill. Wet pavement also loses the horizontal bands. The noon shadow and the low-contrast dusk image retain the road texture and vehicle silhouette. [Continuous 1080p night chase](media/night-road/night-drive.mp4) · [Original continuous night chase](media/coastal-review/night-drive.mp4) · [Sampling and timing data](media/night-road/weather-motion.json)

Over 34 additional night draws after this route, the median sum of active GPU passes was 16.84 ms previously and 16.81 ms with depth validation. The first-to-last GPU timestamp span was 30.97 and 30.87 ms respectively. These are separate instrumented sessions. The scope includes scene and post-processing draws. The recording callback counts also include the cost of capturing the canvas. A sustained 60 fps operating point remains open.

Reproduce the weather pairs with `node bench/transport/chase-weather-motion.mjs URL OUTPUT MODULE_SHA` and generate the sheet with `python bench/transport/chase-weather-report.py PREVIOUS CURRENT PUBLISHED`.
