# Wet-road hit coverage and articulated traffic

The wet pavement uses two half-float attachments from a reflected camera. The first carries donor radiance and coverage. The second carries the donor's world position for estimating the normal-map deflection and rough specular footprint. Both attachments must identify the same covered texels.

At the registered street sample 66, the radiance capture contained 10,700 covered traffic pixels out of 518,400. The former hit attachment reported positive coverage on all 518,400 pixels. Its uncovered background was (0, 0, 0, 1). Three.js r181 clears WebGPU secondary color attachments to that value even when the primary clear uses alpha zero. The previous shader then treated the world origin as a hit on virtual surfaces where the mirror saw empty space. [Native pixel and registration results](media/interactive-performance/heavy-tour/near-mirror.json)

The reflected donor now writes zero in the secondary alpha channel. Empty pixels retain the backend clear value of one. The pavement recovers fractional coverage as one minus that channel at both mip levels before combining hits and dividing the filtered position by coverage. This keeps the former world-coordinate precision, mip filters, sample count, road roughness, normal and Fresnel response. [Road reflection implementation](../src/atmosphere/traffic-reflections.ts)

The donor mesh for an articulated driver shares its source geometry, material, live skeleton and morph weights. It uses the source bind transform and follows the same world transformation. The two steering arms bypass cached command bundles and rest-pose frustum bounds. The numerical regression exercises a moving hand bone on a translated rig and compares the source and donor vertices directly. [Donor construction](../src/atmosphere/traffic-reflection-donor.ts) · [Moving-bone regression](../tests/traffic-reflection-donor.test.ts)

## Native controls

Across ten native station and pickup poses, the previous hit mask recorded 4,741,009 false covered texels out of 5,184,000. The corrected mask recorded zero disagreements with the independent radiance coverage. All previously covered world positions matched within 2 cm. The same body, road normal, roughness and Fresnel settings were used throughout. This is an attachment-contract test, independent of an assessment of how well the wet scene matches a photograph. [Per-pose result](media/traffic-hit/coverage.json)

![Matched wet-road coverage and display-space difference](media/traffic-hit/coverage.jpg)

At ten native poses the test sampled 17 vertices of each actual steering arm and found zero discrepancy between source and donor world positions. These straight-road poses displaced the sampled skin by at most 1.63 mm. A separate all-vertex run exercised both released 2,225-vertex arms on the two turnarounds as well as the straight. Its maximum source/donor error was zero, with maximum departures from bind pose of 19.28 cm and 21.78 cm. The isolated native hand changed five silhouette pixels. In the accompanying whole-car pose, the arm correction produced no covered-position shift over 2 cm. The opaque vehicle can hide the driver from that reflection angle. [Native donor and isolated pixels](media/traffic-hit/driver.json) · [Actual all-vertex steering run](media/traffic-hit/turns.json) · [Reproduction](../bench/transport/driver-road-pose.ts)
