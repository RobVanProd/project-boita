# Daylight through the hero car's window openings

**The car body blocks much more diffuse sky at the side of the driver's neck than at the front of the face.** Adding the opaque car around the posed occupant reduced direct sky return by **44.8% in V5** and **4.7% in V7**. Adding the glazing and following light scattered from cabin surfaces gave a total return **54.4% lower in V5** and **25.4% lower in V7** than the corresponding body-free controls. These are CPU path-tracing results for the isolated car on a sun-free road under BIOTA's noon sky. The images below are verified ordinary captures of the current grip release. [Frame identities](media/driver-overhand/reset-native.json) · [Numeric results](media/cabin-aperture/summary.json)

![The actual driver at noon. Dots locate each traced skin sample, with bars showing the light available to that point in three controlled scenes.](media/cabin-aperture/noon-receivers.jpg)

| Mean unit-albedo return, scene-linear luminance | V7 frontal face and neck, 20 points | V5 side of head and neck, 16 points |
| --- | ---: | ---: |
| Posed occupant and road, direct sky | 0.24160 | 0.30155 |
| Posed occupant and road, total including diffuse bounces | 0.26755 | 0.32916 |
| Complete car with fully clear openings, direct sky | 0.23035 | 0.16633 |
| Complete car with clear openings, diffuse return via vehicle or occupant | 0.01134 | 0.00898 |
| Complete car with clear openings, diffuse return via road alone | 0.00114 | 0.00007 |
| Complete car with clear-sheet reflection and transmission, sky without a diffuse bounce | 0.18846 | 0.14222 |
| Same glass with one to five diffuse bounces | 0.01120 | 0.00774 |
| **Total with the body and glazing** | **0.19966** | **0.14996** |

For the full-car clear-opening case, direct paths reached sky on 39.1% of the cosine-weighted frontal samples and 15.8% of the side/neck samples. The same sky can illuminate the fronts of the cheeks through the windshield while the pillars, roof and seat shelter the head from other directions. The road contributes relatively little diffuse light inside the resulting sky-lit cabin. A separately measured direct sun striking light-coloured seats or pavement could change that result.

The static street field queried at those same positions gives mean sky visibility 0.568 in V7 and 0.442 in V5. These values include exterior street occlusion. Multiplying them by the local sky fractions would assume that trees, buildings and vehicle openings cover independent directions. The full-street closure test needs both sets of occluders on the same rays. In the earlier native corrected skin buffers, diffuse indirect accounted for 81.1% of summed direct, diffuse indirect and environment specular on 16,841 V7 head pixels and 86.5% on 70,373 V5 pixels. The earlier readback covers the original skin pose and a different street build. It establishes the size of that shading component. [Outdoor field implementation](../src/atmosphere/irradiance.ts) · [Native scanned-skin receiver evidence](DRIVER_SKIN_SPECULAR.md)

## Scene registration and transport

* The CPU program calls the ordinary vehicle and driver constructors, poses the actual steering skeleton, both skinned hands, gaze, clothing and scan at time 42, and transforms the rendered layer's geometry into world space. The production grip JSON matches the accepted 281-angle sweep. Both source head matrices reproduce the registered native head matrix. Each of the 36 camera rays hits the skin with no intervening opaque surface. The reference contains 248,405 opaque triangles, 44,946 of them on the occupant, and 9,888 triangles of automotive glazing. [Selected coordinates and input hashes](media/cabin-aperture/witnesses.json.gz)
* The native registration mask supplies per-pixel shading normals. Four fixed points are selected within each of five frontal and four side/neck skin regions. Each point receives two independently scrambled, cosine-weighted sets of 8,192 paths per scene. Reflections from opaque surfaces use a Lambertian model with the actual diffuse texture, vertex colour and metallic diffuse share. Secondary hits use geometric normals. A horizontal plane at road height uses median scene-linear RGB (0.07306, 0.07190, 0.06360) across 8,531 registered pavement samples. Both scenes have the same road and occupant.
* The sky uses the shipped logarithmically encoded panorama, rotation, radiance scale and directional sampling. The sky contains the photographed sky brightness around the sun. The separate directional solar emitter is disabled. Automotive panes use the two-polarization parallel-sheet law at IOR 1.5. One arm measures transmitted paths alone. Another follows reflected and transmitted paths. Opaque interior specular and any tint from the driver's spectacle lenses are excluded. The calculation also excludes street trees, buildings, SSGI, tone mapping and camera exposure. The measured return is diffuse illumination divided by π for a white receiver. A darker skin pixel alone would not identify the error in incident light. [Optical law](../src/world/cabin-glazing.ts) · [Earlier windshield component controls](PANE_TRANSFER.md)
* The independent 8,192-path replicate means for the full glass case differ by 0.19% in V7 and 0.14% in V5. Increasing from 2,048 to 8,192 paths per set changes total return by +0.24% and −0.85%, respectively. Repetition checks numerical sampling at this fixed model and pose. [Lower sample run](media/cabin-aperture/paths-2048.json.gz) · [Full sample run](media/cabin-aperture/paths-8192.json.gz)

## A directional transfer to test on the street

The full-car tracer also accumulated separate aperture and bounced-RGB weights for 32 incoming directions in the car's coordinate system. Eight azimuth sectors cover the full circle and four equal-solid-angle elevation bands span −1 to +1 in local direction Y. Each weight is independent of the sky's colour. The projected result uses the average exterior radiance in each sector. The comparison evaluates the same paths against the full-resolution sky at their exact exit directions. Overcast and sunset reuse the noon geometry and weights with their own registered panorama rotations. [Full directional weights and weather targets](media/cabin-aperture/paths-8192.json.gz)

| Camera | Noon signed bias / normalized absolute error | Overcast | Sunset |
| --- | ---: | ---: | ---: |
| V7 | +4.43% / 4.65% | −5.60% / 5.72% | −8.01% / 8.06% |
| V5 | −3.83% / 3.83% | −5.04% / 5.16% | −4.10% / 4.18% |

The largest individual receiver error was 12.05% at sunset in V7. These numbers cover angular reduction alone at the registered sample positions. The open question is how much of the remaining street-view error comes from the directional light arriving outside each window, and how much comes from approximating it inside the cabin.

For a bounded next experiment, precompute separate angular sky and cabin-bounce transfer on the scanned head. Compare raw per-vertex coefficients with interpolation at the 36 existing receivers, using actual posed triangles, a rotated gaze and a second car heading as holdouts. The current witnesses occupy car-local bounds **x −0.081 to +0.043 m, y 0.948 to 1.115 m, z 0.334 to 0.489 m**. A 32-direction row per vertex is a study representation. Check the accuracy of lower-resolution storage before introducing a production texture. Sample the incoming directional street radiance at the exterior window exits, and evaluate the combination against the same car in the complete static street and measured noon, overcast and low-sun lighting. Keep the sunlight aperture, glass Fresnel and adjacent cabin materials fixed; compare signed bias and absolute error for each named skin region. Until that closure test is run, the isolated results establish directional dependence but provide no calibrated gain for the ordinary shader.

## Reproduction

From a checkout containing the pinned project dependencies, run the commands below. The first command reads published native masks and road buffers. The trace reads the ordinary Car Concept and driver assets already listed by the project. No external City Sample mesh or reference screenshot is used in the calculation.

```powershell
python bench/transport/cabin-aperture/witnesses.py bench/results/cabin-aperture
node --import tsx bench/transport/cabin-aperture/trace.mjs bench/results/cabin-aperture 2048
node --import tsx bench/transport/cabin-aperture/trace.mjs bench/results/cabin-aperture 8192
python bench/transport/cabin-aperture/score.py bench/results/cabin-aperture bench/results/cabin-aperture/scored
```

To regenerate the illustration, run `figure.py` with the scored folder and the folder of unmodified V5 and V7 noon PNGs. It checks the SHA-256 of both source frames against the released grip receipt.
