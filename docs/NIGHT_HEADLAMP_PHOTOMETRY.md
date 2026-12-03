# Headlamp direction and exposure on the night road

The coupeâ€™s bright rear panel sits below its following vehicleâ€™s low-beam cutoff. Putting the measured intensity of a representative US halogen pair into the current scene increased the rear highlight. The existing lamp distribution remains in the street.

![Same camera and exposure with the production beam, the measured angular shape at the original peak, and measured absolute intensity](media/night-photometry/signed-comparison.jpg)

## The registered receiver

In the original night chase, 756 rays traced through the archived camera hit the coupeâ€™s painted rear panel. Its median distance from the following lamp rig was 22.257 m. It was 0.922Â° to the left and 0.772Â° below horizontal. The lenses sat 1.777 m apart. A native WebGPU readback at the centre of the same window returned 22.253 m. The eight light positions, targets and intensities matched the earlier source-isolation study. [Camera, sources and input fingerprints](media/night-photometry/registered.json) Â· [Original lamp controls](CITY_LAMP_MASKS.md)

The independent reference is the University of Michigan Transportation Research Instituteâ€™s 2019 US headlamp survey. Table 1 gives angular luminous intensities for 62 tungsten-halogen lamps. BIOTAâ€™s trial fitted 169 directions; the remaining 756 directions gave a median absolute relative error of 4.69% and a 90th-percentile error of 16.27%. The measurements describe a market-weighted population. The lamp model and aim on either virtual vehicle have no matching physical specimen. [UMTRI report and methods](https://deepblue.lib.umich.edu/bitstream/handle/2027.42/154777/UMTRI-2019-5.pdf?sequence=1) Â· [Angular fit and checkpoints](media/night-photometry/angular-fit.json)

The current model places about 8.12 lx on the median rear-panel sample. The corresponding prediction for a pair of median halogen sources is 64.88 lx. Applying the surveyâ€™s 25th- and 75th-percentile directional fields gives 54.32 and 79.47 lx at that receiver. These calculations use the two physical lens positions, their individual emission angles, inverse-square attenuation and the surface normal. The production control retains Threeâ€™s finite-distance falloff and source colour.

## What reaches the camera

All four captures use the same frozen instant, geometry, car paint, source positions and exposure. A native surface pass separated the following vehicleâ€™s direct contribution from the street lights, other vehicle beams and emission.

| Beam treatment | Mean follower illuminance on rear paint | Mean follower direct light on rear paint | Mean direct light on near road |
| --- | ---: | ---: | ---: |
| Production | 8.17 lx | 2.549 | 0.114 |
| Measured shape at original peak | 9.66 lx | 2.750 | 0.105 |
| Measured absolute intensity, original range | 61.73 lx | 17.579 | 0.171 |
| Measured absolute intensity, inverse-square range | 63.83 lx | 18.174 | 0.173 |

The last two columns are scene-linear luminance. In the production rear-paint measurement, the following beam contributed 0.134 diffuse, 1.545 base specular and 0.870 clearcoat. Specular reflection and clearcoat therefore supplied 94.7% of its direct return. The adjacent asphalt receives a larger share of its direct lighting from the fixed street practicals. [Receiver and material decomposition](media/night-photometry/receiver-regions.csv)

A separate 18% Lambertian witness isolated the unit conversion. A native AMD RDNA 3 WebGPU render sampled 640 directions and distances across the four controls. Illuminance recovered as Ï€ times linear luminance divided by reflectance agreed with the analytical prediction within 0.083% at every sample above 0.03 lx. The tested distances were 10, 22, 40, 55 and 75 m. The ACES exposure in the actual scene is 0.96. For a neutral 18% surface at 8.36 and 65.75 lx, that transfer would produce approximately 193 and 249 on an 8-bit sRGB display before bloom. A physically matched camera exposure or a measured directional BRDF for this coupe would be necessary to determine the right final highlight. [Native card samples](media/night-photometry/card-lux.csv) Â· [Neutral exposure calculation](media/night-photometry/neutral-exposure.json)

## Light that reaches the roadway

The finite-distance window removes all projected headlamp light beyond 62 m. A 75 m native card also showed why extending it needs a corresponding update to the projectorâ€™s far plane. Outside that projection Three r181 can return the unmodified spotlight colour.

The vehicle beams cast no geometry shadows. On a horizontal grid at the coupeâ€™s contact height, the original opaque vehicle mesh blocked both following lamps at 378 of 900 sample points between 24.5 and 42 m forward. The production beam still predicts a median 0.183 lx at those blocked points. The measured source would leak about 1.02 lx without visibility. This is an isolated geometric road-plane test. The rendered road includes additional lights, normals and height variation. [Road visibility witness](media/night-photometry/road-visibility.json)

## The false lamp in the oncoming grille

The oncoming car showed a bright spot in its central grille emblem between the actual headlamp lenses. Two sampled opaque pixels on the emblem had zero emission and direct luminances of 63,364.57 and 6,671.86. Disabling only this car's own beam reduced both to approximately 0.00007. The surfaces lay 10.9 to 11.2 cm from the combined spotlight's origin and about 70 to 79 cm from the individual lenses. Both were 9.8 cm forward of its projector.

Three r181 applies the spotlight's full unpatterned intensity when a point lies outside the projector volume. Its default near plane was 0.5 m. The street now projects the authored headlamp pattern down to the spotlight's inverse-square clamp radius. For the 0.68-radian cone, a 0.1 m radius gives an axial near plane of 0.07776 m at the rim. The source positions, colours, intensities, optical pattern, vehicle materials and exposure were held fixed.

![Native night chase and grille detail before and after restoring the low-beam pattern at the nearby surface](media/night-photometry/close-source.jpg)

On the clean production scene, the corrected emblem pixels measured 0.00223 and 0.00029. Across the full front window, median direct luminance moved from 0.05214 to 0.05209 and the maximum fell from 65,504 to 34.25. The headlamps remain visibly lit. A 5 mm near-plane control gave the same values in that window. The road and hero rear direct buffers remained byte-identical, and restoring the original projection reproduced every sampled value. The separate hero-rear highlight remains an open material and exposure question. [Per-pixel geometry and controls](media/night-photometry/near-plane.json) · [Dense measurements](media/night-photometry/near-plane.csv) · [Projection regression](../tests/headlamp-projection.test.ts)

## Reproduction

Build the included experiment in a separate checkout of the recorded production revision. The overlay contains the angular model, original-geometry ray witness, matched camera and per-light capture harness, neutral card, and score scripts. The experimental material and capture hooks are confined to that checkout. The original lossless captures and float buffers remain on the workstation. [Study source and commands](media/night-photometry/study-source.zip)
