# Coastal visual review

**Baseline verdict · FAIL.** I reviewed the ten supplied 3840 × 2160 PNGs and the registered production views from the release distributed at `997733e`. Adjacent native crops show three recurring problems. Outside the planted strip, the substrate and distant crowns lose their structure. From above, the shore and submerged ground resolve into broad bands or patches. At cabin distance, the driver's wrist, forearm and fingers break the impression of a person operating the vehicle. [Release checks](STREET_LIGHTING_RELEASE.md) · [Standing acceptance criteria](BIOTA_STANDING_GOAL.md)

The reviewer selected eight additional camera poses and three motion windows before the next production experiments. Their geometry-only registration was based on the existing layout, station tree location, boat path and vehicle camera rigs. Every declared view is retained, including an obstructed or unflattering view if one occurs. Later comparisons use the same recipe. All scores below belong to one independent agent preflight. Final perceptual acceptance belongs to human reviewers. [Frozen camera recipe](../bench/transport/holdout-poses.json)

## Source inventory

The filenames identify the owner's actual local images. Each is 3840 × 2160. The full SHA-256 values and the holdout capture metadata are in the receipt. The ten thematic pairs use nine distinct ordinary captures because the service-lot and path references share V1. The closer workshop holdout adds independent evidence of the service lot. Original pixels and private comparison sheets stay with the local references. [Reference folder](https://drive.google.com/drive/folders/1ZChzkWYsQOdQxkiVT4HD-SGpoNWt_npN) · [Source fingerprints and camera receipt](media/coastal-review/holdouts.json)

| Supplied filename | Reference category | Fixed comparison | Additional view |
| --- | --- | --- | --- |
| `4faa5bfd-005a-4326-8911-ba9c21583081.png` | Driving toward low sun | V0 sunset | Full tour |
| `781eb1b6-7f95-4e24-905a-207d8176d8b4.png` | Passing traffic at standing height | V2 noon | Wet bank, overcast crown |
| `f525b638-9398-4dea-aef3-d9c9fc610844.png` | Footpath from above | V1 noon | Wet bank |
| `f5c37835-d054-4ee1-8b4f-1228d1c84290.png` | Service yard from above | V1 noon | Lower oblique workshop |
| `5261cff4-d826-4e5e-85c8-43343aac57ef.png` | Coastal horizon | V3 noon | Standing shoreline, low launch |
| `01e15c40-1748-4b16-b25f-7a4b4fedb491.png` | Boat, wake and visible seabed | V4 noon | Oblique shoal, low launch |
| `03e122c3-9a00-4232-8dba-ae719b41066c.png` | Driver in low sunlight | V7 sunset | Oblique windshield |
| `5def97ae-8eb9-4c36-a729-9e72693a93b2.png` | Daylight occupancy | V7 noon | Oblique windshield, night cabin |
| `0e9b5dd2-b2d1-485c-aeba-b4d1258d1bcd.png` | Dusk road | V0 dusk | Tour |
| `a31e9207-f00f-45c3-8576-a2ba0ef93639.png` | Headlight reach | V0 night | Night cabin |

The installed release's ordinary JavaScript SHA-256 is `9fe24f126961805219da951809db719dd4bf96f03341ea28af104e58f1e7a8e9` from clean source `de902c005480287fb02a686bb0422692728bdd24`. The static source comparisons use the existing 64-frame-settled captures, high WebGPU at native 1920 × 1080, seed 20261201, time 42 s, default weather response, the actual hero, five City models and close/detail switching. The ordinary 48-case matrix remains required. The holdout runner uses the same bundle, asset choices and pipeline. Its camera access adjusts the eye, aim and lens and permits the upward look required by the crown pose. It records camera and projection matrices, fleet detail, sun, sky, wind, exposure, wetness and both resolutions. [Standard cameras and route](../bench/presets.json) · [48-view gallery](media/street-lighting-release/camera-weather-grid.jpg) · [Release asset hashes](media/street-lighting-release/receipt.json)

## Baseline scores

Scores use the brief's 0–5 scale. An overall assessment is the visual judgement of this reviewer. A dash denotes a dimension outside the composition; U means insufficient evidence. The three recorded real-time motion windows are reviewed separately below. Composition changes between original settings, camera angles, cloud cover and time of day limit the diagnoses that can follow from a thematic pair.

| Category | Scale and composition | Asset detail | Light | Shadows/contact | Vegetation/terrain | Water/air | Motion | Overall | Dominant observation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Sunset drive | 3 | 3 | 2 | 3 | 2 | 3 | U | 2 | Traffic and road scale read, while much of the lot and road merge into grey masses. The road and low sun are differently aligned in the two images. |
| Passing traffic | 4 | 3 | 3 | 3 | 2 | 3 | 3 | 3 | The near pickup and road have convincing scale. Repeated frond shapes, dark canopy clusters and a sharp transition into pale bank undermine the street. |
| Overhead footpath | 2 | 2 | 2 | 3 | 1 | 2 | U | 2 | Large light green spaces separate independent plants. Local detail disappears from the exposed ground. The source is closer to the ground than V1. |
| Service lot | 2 | 2 | 2 | 3 | 2 | 2 | U | 2 | The broad paved rectangle, long roof and fence dominate V1. The paved area lacks a varied transition into storage, circulation and the roadside edge at this scale. |
| Harbor profile | 3 | 3 | 3 | 3 | 2 | 3 | U | 3 | Hull scale, horizon and shore separation read well. Pier supports and the flat succession of dark silhouettes stand out behind a repetitive wake. |
| Boat and seabed | 3 | 2 | 3 | 3 | 2 | 2 | 2 | 2 | Strong, smooth bright/dark bottom patches and a repeating wave print dominate. White foam retains a conspicuously banded, narrow shape behind the hull. |
| Driver at sunset | 3 | 2 | 2 | 2 | – | – | U | 2 | A broad blue-grey windscreen reflection competes with the face. Below the glass, the hands, torso and seat have too little material and form variation. |
| Daylight occupants | 3 | 2 | 2 | 2 | – | – | U | 2 | In the native close-up, lobed fingers and hard forearm planes stand out against the detailed wheel. Reference and BIOTA use different cabin and seating designs. |
| Dusk drive | 3 | 2 | 2 | 3 | 2 | 2 | U | 2 | The bright sky remains legible, but much of the roadside and both near vehicles flatten into dark, weakly separated silhouettes. |
| Night road | 3 | 2 | 2 | 2 | – | 3 | 1 | 2 | The near front/rear vehicle panels contain large light pools; the surrounding road has few smaller, readable pools of light and shadow. |

The lighting scores are assessments across the material relationships in the images. The supplied scene compositions sometimes place a different source or foreground object under the sun. Only matched same-scene renderer controls can isolate an error in indirect lighting. [Released-tree control](RELEASED_OAK_LIGHT.md) · [Windshield control](WINDSHIELD_NEAR_FIELD.md)

![Baseline holdout cameras captured using the ordinary production shading](media/coastal-review/holdouts.jpg)

## What the holdouts expose

The wet bank demonstrates a boundary at standing height. Blades and fallen leaves appear in front of the camera; farther along the same surface the ground becomes mottled green with isolated saplings and little rooted cover. From the workshop camera, bushes, coarse cards and empty turf remain visible on both sides of the road. Under the overcast oak, the silhouette is recognizable but the middle of its crown and some supporting limbs merge into near-black masses.

The near-level launch reads as a floating vessel and its shimmer reflection lies beneath the hull. The oblique shoal exposes the broad seabed patches and repetition in the wake behind the same boat. The slanted windshield holdout exposes dark and blue reflected masses ahead of a poorly separated face. In the night cabin the hands stay at the wheel, but the driver's head and forearms, the central wheel hub and the strong local panel highlights look simplified. These failures remain even outside the standard camera set.

![Four native crops of ground, water, driver hand and night pavement](media/coastal-review/surface-crops.jpg)

## What moves

The recorder sampled the continuously running production draw loop in real time with the display canvas at 1920 × 1080. During three six-second windows traffic advances past a standing observer, the camera follows the launch above its wake, and the camera follows the hero at night. BIOTA starts each window at 42 s. Sampled street frames show continuous traffic past the sidewalk; the moving boat maintains contact and leaves a trail which repeatedly forms the same narrow series of bright lobes. The stationary road lacks the severe foreground defect visible during the night chase: several bright traces of the rear sill and side contours repeat across the asphalt underneath the car. They persist as roadside objects pass and oncoming lights sweep over them. Their temporal cause needs a controlled experiment. Other reference categories retain U for motion pending a matching review. The table assigns the night temporal dimension 1. [Full-size real-time night capture](media/coastal-review/night-drive.mp4)

![Stationary and moving native crops beneath the hero rear bumper](media/coastal-review/night-motion.jpg)

## Reproduction

Use the local installed fleet and preview. Supply the full SHA-256 of the production JavaScript for the build under review. The camera recipe lives in source control. Raw native PNGs, uncropped real-time clips and per-frame callback times are retained under the selected output directory. Capturing the screen into a movie can itself affect cadence. Use the separate focused and sustained performance runs for frame-time acceptance.

```powershell
$out='bench/results/coastal-review/baseline'
node bench/transport/holdout-capture.mjs http://127.0.0.1:5185 $out 9fe24f126961805219da951809db719dd4bf96f03341ea28af104e58f1e7a8e9
python bench/transport/holdout-report.py $out bench/results/reference-originals docs/media/coastal-review --standard bench/results/lighting-release/de902c005480287fb02a686bb0422692728bdd24/refs
```
