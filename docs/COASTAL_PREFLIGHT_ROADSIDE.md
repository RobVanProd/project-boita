# Independent roadside review, 3 December 2026

The ordinary pickup reflection in `ed73a17` loses the dark vertical boundary visible in both wet-road crops. Its dark centre and the tire contact remain legible. The curb change is subtler. Its upper vertical face catches a broader, less concentrated reflection, while the adjacent paving still reads as a different material. This review covers the two published 1280 × 720 comparisons at `0ad24d1`. [Pickup comparison](media/roadside/wet-pickup-reflections.jpg) · [Curb comparison](media/roadside/curb-drainage.jpg)

| Same-pixel measurement | Station view | Second view |
| --- | ---: | ---: |
| Median pickup-edge step, previous → released | 0.09201 → 0.01088 | 0.04827 → 0.00700 |
| Reduction in median step | 88.17% | 85.49% |
| Change in mean reflected core | 0.00% | +1.49% |
| Upper curb-face wet roughness, previous → corrected | 0.503 → 0.734 | 0.477 → 0.729 |
| Reduction in upper-face reflection highlight spread¹ | 30.19% | 51.11% |

¹ The curb’s second view is the opposing curb. Spread is the 90th percentile minus the median. The mean reflected luminance actually increased on each face. I recalculated the pickup edge from the original linear floats after subtracting the missing-donor control. Expanding the search 24 pixels to either side, the strongest column median fell from 0.0920 to 0.0169 and from 0.0483 to 0.0179. I independently checked the curb arithmetic and 40 equal dry-region hashes from the recorded region statistics. [Pickup controls](WET_TRAFFIC_REFLECTION_EDGES.md) · [Curb controls](WET_SURFACES.md)

**Outstanding release check.** Both pickup views freeze traffic at 42 seconds. The second rotates the aim by 3.82° around the same eye. Translate the camera across the parked pickup, then move the pickup past a fixed camera, with the no-donor replay matched at each instant. At native 1080p, inspect the reflected silhouette as it crosses the capture boundary. Projection validity still switches at the rectangle’s edge. Whether this produces a visible jump remains open. The shader also adds one level-five sample whenever the reflection branch runs. Compare timed baseline and release runs without readbacks to price it. [Receiver code](../src/atmosphere/traffic-reflections.ts)

**Next ordinary-scene experiment.** Prioritize the cabin’s directional daylight. In the isolated car, the opaque body removed 44.8% of direct sky return at the side of the driver’s neck and 4.7% across the frontal witnesses. Compare the complete street and car under noon, sunset and overcast light at V5 and V7, measuring direct sky, cabin bounce and final skin separately at the registered receivers. Hold the steering pose, glass and exposure fixed. This tests a source-backed cause across two prominent views. Second, isolate the severe rear-vehicle highlight seen in the earlier V0 night review with a fresh registered night capture and separate emitter, receiver and exposure controls. These two wet studies supply no new night or cabin measurements. [Cabin witnesses and holdouts](CABIN_APERTURE.md)
