# Native driver daylight at the station

A bounded native WebGPU experiment tested the [whole-head daylight transfer](CABIN_WHOLE_HEAD.md) at 1920 × 1080 on the RX 7800 XT High profile. It rendered the actual photographic skin and two steering hands, followed by the registered white unit-diffuse receiver to isolate incoming light. The two station noon cases share the pose, sky, street field and seven fleet detail files with the registered Cycles experiment.

| Station noon | V5 side | V7 front |
| --- | ---: | ---: |
| Native direct-sky Y | 0.06998 | 0.11731 |
| Cycles direct-sky Y | 0.06882 | 0.11433 |
| Direct-sky signed bias | +1.68% | +2.61% |
| Normalized absolute direct-sky error | 8.52% | 3.15% |
| Normalized absolute difference from packed CPU projection | 0.0344% | 0.0294% |
| Total diffuse indirect signed bias against Cycles | +40.83% | +26.56% |

The Cycles direct-sky comparison also uses its sun-off direct bake, which permits direct contributions from emissive geometry. The runtime direct-sky calculation contains only the exterior sky.

The shader leaves the original skin albedo, normal map, material roughness, IOR, specular intensity and vertex color intact. Direct skin, reflection and G-buffer samples were recorded before substituting the white receiver. World-space hashes for both deformed steering hands agree across cameras. Each hand contains 2,225 vertices and three bones. Against the earlier station baseline, the skin albedo matched exactly in both views. That baseline predates the accepted collar and gauge changes. An exact same-bundle comparison is included below.

## Why total diffuse still misses

The existing field supplies the following bounced light to those unit receivers. Reconstructing the normal production field on CPU reproduces the native bounce component within 0.056% normalized absolute error in V5 and 0.054% in V7. The Cycles sun-off control retains the sky and authored emitters, including the dashboard. The hardware estimate uses sky and sunlight from the street field. The field independently quantizes sky-only and combined lighting, so subtraction estimates the sunlight-driven contribution.

| Linear Y | V5 native field | V5 Cycles | V7 native field | V7 Cycles |
| --- | ---: | ---: | ---: | ---: |
| Street sky / Cycles sky and authored emitters | 0.02291 | 0.00787 | 0.02622 | 0.01377 |
| Bounce driven by direct sun | 0.02024 | 0.00362 | 0.03444 | 0.01252 |

The field represents the street surrounding the vehicle. Energy returned by the materials inside the cabin depends on the openings, nearby surfaces and their orientation. The street sky term exceeds even the combined sun-off reference at both receiver regions. Subtracting the sun-off reference from the sun-on reference isolates the solar contribution while cancelling authored emission. An emitter-only control can resolve the remaining source split.

The test had one draw for the original head with **one extra uint32x4 vertex attribute**. Four WGSL unpack operations recover its eight IEEE half coefficients. This preserves the 16-byte stride with the installed Three.js WebGPU backend. Hardware cost and live changing illumination between the two measured route positions remain open. The two regional lighting arrays contain 192 bytes of numerical RGB data or 256 bytes with GPU padding.

The [native receipt](media/cabin-street/whole-head-native-noon.json.gz) contains all 36 original receiver pixels, material and posed hand fingerprints, linear AOV returns, source and bundle checksums and both reference seeds. The isolated native test source was `1686b7c196458d96219b5d37ac713ce6c2c7002f`, with bundle SHA-256 `d4c77a8e5b93776b9a14ffdcfe183bb1218da0b9e4422962f3088ed46de3bcc8`. An explicit fixture switch enabled the trial.


## All twelve registered native cases

The shader ran at the original station and return poses, using the same two regional lighting banks for both cameras at each time and weather. Every run verified the exact held skin and camera transforms, projection, active fleet detail, geometry files, frozen time, HDR input and output resolution before capture. The table gives normalized absolute scene-linear luminance error against the independently traced aperture and street paths.

| Sky | V5 station | V7 station | V5 return | V7 return |
| --- | ---: | ---: | ---: | ---: |
| Noon | 7.85% | 5.20% | 9.64% | 5.76% |
| Overcast | 7.94% | 2.47% | 6.51% | 4.86% |
| Sunset | 8.02% | 4.24% | 9.72% | 5.32% |

Largest absolute error was **9.72%**, and the largest signed bias was **+4.38%**. The readbacks matched the binary16 CPU projection within **0.048%** normalized absolute luminance error. Channel maxima against full traced paths were **11.64% red**, **9.69% green** and **7.70% blue**. The red-channel maximum occurred in V5 at return sunset. The 10% acceptance threshold was registered for luminance.

A separate ordinary launch of the same immutable bundle rendered both station noon controls with original street-field shading. Across all 36 recorded skin samples, albedo, world normals, direct light, specular reflections and unit direct light matched the trial exactly. Both posed hand vertex hashes matched across shader modes and cameras. For white-receiver indirect-minus-sky, the largest per-channel difference between modes was 0.00049 scene-linear units after half-float AOV subtraction. Mean actual-skin opaque beauty Y decreased from 0.08732 to 0.05067 in the V5 sample and from 0.11755 to 0.09027 in V7.

The overview shows visibly more shade on the back of the driver's neck in V5. Through the V7 windshield the difference is smaller. The broad blue pane reflection remains prominent there. The low, angular shading boundary on the back of the neck appears in both versions. Each lower strip is a 1:1 native crop with the same coordinates on both sides.

![Same-bundle cabin daylight comparison with station views and full-resolution face crops](media/cabin-street/whole-head-daylight.jpg)

The [complete native measurements](media/cabin-street/whole-head-native.json.gz) retain every recorded sample, both ordinary controls, camera matrices, source hashes and skin/hand metadata. These six discrete lighting states establish an isolated direct-sky result. The emitter-only source measurement, separate excess bounce, continuous route coverage and runtime cost remain open.
