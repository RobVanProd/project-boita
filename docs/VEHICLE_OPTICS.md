# Windshield and pickup paint

The street coupe's windshield has one air–glass–air sheet. The former shader averaged the two polarization components at the first boundary and then evaluated internal reflections. The revised shader evaluates the sheet for each polarization before averaging. This changes the reflected fraction most at shallow viewing angles to the pane.

![The cabin, previous windshield and revised windshield at three measured angles](media/station/windshield.jpg)

| Angle from the pane normal | Previous reflected weight | Revised reflected weight | Clear-sheet calculation |
| --- | ---: | ---: | ---: |
| 8.0° | 7.69% | 7.69% | 7.69% |
| 44.8° | 9.53% | 9.23% | 9.24% |
| 69.4° | 28.20% | 26.17% | 26.19% |

All three views kept the production cabin, pose, environment and exposure. The test inspected scene-linear pixels where a ray hit the windshield once with cabin geometry behind it. Rendering the identical pane against black and white shader controls isolated its angular weight. The windshield is colorless, with no tint texture. Near frontal incidence the sampled reflected blue radiance was 0.0548 and transmitted cabin blue was 0.0297. A bright sky over a dim cabin can therefore dominate the glass even at 7.69% reflectance. Middle-angle samples included a particularly bright environment reflection. Cabin illumination and the accuracy of the environment reflected from that location remain separate review items. [Linear samples, camera matrices and paint inventory](media/station/optics.json)

The [windshield environment and cabin study](CABIN_REFLECTIONS.md) keeps this calculated weighting and moves the camera through a fixed reflection target.

## Pickup panel curvature

The strip test rotates the incorporated City Sample pickup through 72 poses at 24 fps under four rectangular neutral lights. The original body normal map, substrate roughness of 0.40, metallic parameter of 0.57, full clearcoat and coat roughness of 0.06 remain active. The bright bands trace the wheel arches and reveal an angular transition across the rear panel. This pass changes the windshield on the coupe. The pickup provides a separate paint and geometry control. [Moving strip reflections](media/station/paint-strips.mp4)

![Three poses of the pickup under the studio strips](media/station/paint-strips.jpg)

## Color pipeline

A GPU test fed byte 128 through both a color and a data texture. The linear-target readings were 0.21582 and 0.50195. With display tone mapping temporarily disabled, the screen readings were 128 and 188 respectively. All 24 registered ground and material texture slots passed the role audit. The experiment restored production exposure and tone mapping after each probe.

## Reproduce

Use the local licensed City pickup for the paint study. Build both versions from separate checkouts with the same assets. The second build selects the corrected output directory. Run the production preview in each checkout. The URLs below assume ports 4173 and 4174. The runner supplies the transport-fixture flag and fixes the camera, weather and clock.

```powershell
# In the previous checkout, copy the three automotive bench scripts into bench/transport first.
node bench/transport/build-automotive-optics.mjs
# In the revised checkout
node bench/transport/build-automotive-optics.mjs --corrected
node bench/transport/capture-automotive.mjs http://127.0.0.1:4173/lab-vehicle-optics/ bench/results/optics-before
node bench/transport/capture-automotive.mjs http://127.0.0.1:4174/lab-vehicle-optics-corrected/ bench/results/optics-after glass
python bench/transport/score-automotive.py bench/results/optics-before bench/results/optics-after bench/results/optics-review
```
