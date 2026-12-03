# Shoreline breakers on the water surface

The shallow breakers follow the water surface. At the same standing camera, white foam still gathers and breaks into patches while the dark straight-sided band disappears. The upper row shows noon. The lower row shows wet weather. The crops come from paired native 1920 × 1080 frames on the RX 7800 XT with the full production fleet installed. [Registered cameras and file fingerprints](media/shore-breakers/measurements.json)

![Before and after at the same camera in noon and wet weather](media/shore-breakers/shore-wash.jpg)

## Confirming the cause

The old breaker mesh ran about 19 mm above the waves. Setting its opacity to zero reproduced the hidden-mesh primary color exactly but continued to write replacement values to the packed lighting, normal and motion buffers. Screen-space lighting then darkened the water beneath it. The test held the camera, simulation time, weather, exposure and settling sequence fixed. The region spans 1,344 × 400 pixels. The threshold is 0.002 in the captured linear buffers. [Registered experiment](media/shore-breakers/registration.md)

| Measurement | Noon | Wet |
| --- | ---: | ---: |
| Pixels darkened by the zero-opacity strip relative to the hidden strip, after screen-space light | 20,657 | 21,391 |
| Pixels brightened by the authored strip, after screen-space light | 4,620 | 4,761 |
| Pixels brightened by the surface breakers, after screen-space light | 12,076 | 13,312 |
| Pixels darkened by the surface breakers beyond the threshold | 0 | 0 |
| Pixels changed in the normal, motion or transport attachments by toggling surface breakers | 0 | 0 |

The hidden legacy strip and the new foam-off control share bit-identical normal, motion and transport attachments. Their primary color differs beyond the threshold at 22 noon pixels and 21 wet pixels in a few rows near the horizon, outside the active breaker region. The frame's reported draw calls fall by two in each view. A foreground tour timing run is still due for this build. [Component deltas and all capture receipts](media/shore-breakers/measurements.json)

## Foam and wave motion

The water now shades the shore foam with the same incident light as the propeller wash. The 1,404-byte two-channel strip records the surveyed contact and the incoming crest along the beach. The shader uses those samples to place the broken foam band on the displaced waves. The shore and wake inputs are composed independently so the same control can measure the breakers while keeping the launch wash in the scene.

The first surface candidate failed the visual check because the combined shader lost the shoreline signal. The accepted source distinguishes the two inputs at the water material and verifies their combined output. In the 32 × 32 native probe, 59 pixels exceed one percent coverage. Frozen and backward-seek results reproduce the complete coverage buffer exactly. At a different simulation time the largest per-pixel coverage change is 0.4582. The measured wave velocity stays within the signed analytic range. [Native motion result and source fingerprints](media/shore-breakers/motion.json)

## Reproduce

Serve the clean original and candidate builds on separate loopback ports with the same asset library. The archived bundle hashes identify the captured builds. The raw half-float attachments and PNGs stay in the output directories so subsequent scoring can verify each fingerprint.

```powershell
node bench/transport/shore-wash-capture.mjs $oldUrl $oldOutput $oldBundleSha ribbon
node bench/transport/shore-wash-capture.mjs $newUrl $newOutput $newBundleSha surface
python bench/transport/shore-wash-score.py $oldOutput $newOutput $pairedOutput
npm run bench:water-motion -- --out=bench/results/shore-wash/motion
```
