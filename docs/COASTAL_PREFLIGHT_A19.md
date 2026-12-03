# Coastal visual preflight · 3 December 2026

**Visual gate FAIL on production source `a19b48d`.** Four of the ten categories score 3 and six score 2. The scanned limestone reads as fractured rock at eye height. The skipper now reads as a person at the helm, and the oncoming grille is legible at night. The most persistent failures are visible across several cameras: the ground thins to a coloured plane, the night car carries an intense white patch, and the driver remains difficult to separate from the reflected sky. [Frozen rubric and acceptance thresholds](BIOTA_STANDING_GOAL.md) · [Previous independent review](COASTAL_PREFLIGHT_E1.md)

One independent agent reviewed the ten owner-supplied 3840 × 2160 originals and verified each against the registered SHA-256. The production evidence includes 48 camera/weather stills after 12 settling frames, ten longer stills after 64 frames, four registered shoreline views and three fresh native recordings. The stills use the high profile at 1920 × 1080, seed 20261201 and time 42. All sets report the released JavaScript SHA-256 `52919b36d46dbeecc389c5e50d09e8cdfc012c15c123d350dcc79f1aeca647c0`. The private reference pictures use different compositions and sun positions. The scores judge comparable subjects at the appropriate scale. [Reference inventory and camera mapping](COASTAL_REVIEW.md)

| Reference category and fixed view | Proportions | Asset detail | Light | Contact | Vegetation / terrain | Water / air | Motion | Overall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sunset drive · V0 sunset | 3 | 3 | 2 | 3 | 3 | 3 | U | 2 |
| Passing traffic · V2 noon | 4 | 3 | 3 | 3 | 2 | 3 | 2 | 3 |
| Footpath · V1 noon and closer path | 3 | 2 | 3 | 3 | 2 | 3 | U | 2 |
| Service yard · V1 noon | 3 | 3 | 2 | 3 | 2 | 2 | U | 3 |
| Coastal horizon · V3 noon | 3 | 3 | 3 | 2 | 3 | 3 | U | 3 |
| Boat, wake and bed · V4 noon and stern turn | 3 | 3 | 3 | 3 | — | 3 | 3 | 3 |
| Driver in low sun · V7 sunset | 3 | 3 | 2 | 3 | — | — | U | 2 |
| Daylight occupants · V7 noon | 3 | 3 | 2 | 3 | — | — | U | 2 |
| Dusk road · V0 dusk | 3 | 3 | 2 | 3 | 2 | 2 | U | 2 |
| Headlight reach · V0 night | 3 | 3 | 2 | 2 | — | 3 | 3 | 2 |
| **Mean of scored views** | **3.10** | **2.90** | **2.40** | **2.80** | **2.33** | **2.75** | **2.67** | |

The pass threshold is 4 in every overall category and applicable dimension mean, with every individual score at least 3. U means the corresponding view and weather lack a reviewed release recording. A dash indicates an inapplicable dimension. Coordinates below are upper-left image coordinates in native 1080p.

## What should change next

1. **Resolve the discontinuity between plants and substrate from the shoreline to the service lot. Severe.** In `tideline-noon.png` at (524, 338), the new rock crest, shaded sides and uneven feet are convincing. Beside it, and in the wet view at (1240, 685), angular ribbon-like shoots stand in separated clumps over nearly uninterrupted sand. At altitude, `path-scale-noon.png` at (570, 255) and `V1-noon.png` at (175, 278) show a smooth pink or green field between detailed crowns. V2 has a credible low rooted strip along the sidewalk. Carry its occupancy and soil transitions into the bank, with a distance representation that preserves occupied versus bare areas. Compare the same ground at standing and aerial scale. [Shoreline geometry studies](SHORE_CONTACT.md)
2. **Redistribute local light and surface response on the road and forecourt. Severe on the night car.** In the 64-frame V0 night images, the teal oncoming grille improves from 132.8 to 63.4 mean display luma between e1 and a19. The hero trunk stays at 218.5 in both, with 39.75% of its sampled pixels at or above 235. This white patch persists while other vehicles and lights move. At sunset the yard and road merge into large, similarly dark surfaces. Under rain the forecourt becomes almost white while the adjacent asphalt still has legible detail. Isolate the hero's incident light and paint response and the wet forecourt's reflected sky before changing exposure. Measurements use 8-bit display RGB weighted by 0.2126/0.7152/0.0722, with half-open rectangles (1430, 618)–(1537, 675) for the grille and (875, 712)–(1100, 780) for the trunk. [Night source and receiver experiments](NIGHT_HEADLAMP_PHOTOMETRY.md)
3. **Bring the human figures and their surrounding surfaces up to the quality of the vehicles.** The new skipper's face, hair and vest replace the old primitive silhouette. The stern turn still shows large, uniformly clean seat and deck surfaces. In `V2-noon.png` at (535, 422), the sidewalk pedestrian has separated, rounded limb segments beside detailed traffic. In `V7-sunset.png` at (685, 380), a broad blue reflection covers a front-facing driver and flattens the face and shirt. In the fixed (750, 380)–(1240, 690) face/upper-body rectangle, mean absolute RGB differences from e1 are 0.18 codes at noon and 0.10 at sunset. Test the cabin illumination, reflected surroundings and occupant shape with the same pane at multiple angles. [Skipper geometry evidence](LAUNCH_OPERATOR.md) · [Cabin shadow controls](DRIVER_CABIN_LIGHT.md)

The harbor and overhead wake remain among the stronger daylight views. V4 shows visible seabed patches, a hull shadow and foam opening into gaps behind the motor. The harsher V3 sunset and dusk checks show a straight dark boundary in the sun glitter extending from the bow far into foreground water, near (805, 902) at dusk. A subsequent CPU ray test located the painted hull on the receiver-to-sun path. The measured image edge follows the predicted occlusion boundary to within one pixel across the registered strips. Its penumbra width remains uncalibrated. [Geometry and native comparison](WATER_SHADOW.md)

![Eight unscaled production crops of shoreline, people, water and vehicle lighting](media/coastal-review/a19-native-crops.jpg)

## Motion evidence

All three 1920 × 1080 VP9 file digests match the a19 motion manifest. Durations below are first-to-last decoded presentation timestamp spans.

| Release recording | Decoded frames / span | Observation |
| --- | ---: | --- |
| V2 noon traffic | 112 / 5.909 s | Pickup recedes, oncoming cars cross its path in screen space, and the pedestrian advances. The clip has a 612 ms presentation gap beginning at 0.380 s. A separate 265 ms gap near 2.55 s corresponds to a 265.4 ms callback interval. It cannot demonstrate uninterrupted motion. |
| V0 night drive | 114 / 5.889 s | Traffic, poles and the road move continuously across the sampled sequence. Native bumper crops at half-second intervals show a single plate and under-bumper highlight. The earlier multiple bright traces do not recur in these samples. The large rear hotspot persists. |
| Stern turn | 312 / 5.952 s | The operator and hull remain coherent through the heading change. Foam breaks up and changes direction behind the launch. Deck and seat detail remains sparse when the stern occupies much of the screen. |

The separately instrumented performance runs determine the interactive frame-time gate. The turn, night and cabin component studies have other bundle hashes and support their respective isolated comparisons. Only the three current recordings contribute to the motion scores above. The exact local evidence is in `bench/results/standing-goal/combined-a19b48d/matrix-release/{matrix,references,motion}` and `bench/results/standing-goal/shore-pane-preview/combined`.

![Production motion samples with timestamps from the three a19 recordings](media/coastal-review/a19-motion.jpg)
