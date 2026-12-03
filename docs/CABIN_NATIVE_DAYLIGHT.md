# Native driver daylight at the station

A bounded native WebGPU experiment tested the [whole-head daylight transfer](CABIN_WHOLE_HEAD.md) at 1920 × 1080 on the RX 7800 XT High profile. It rendered the actual photographic skin and two steering hands, followed by the registered white unit-diffuse receiver to isolate incoming light. These first two cases share the station pose, sky, street field and seven fleet detail files with the registered Cycles experiment.

| Station noon | V5 side | V7 front |
| --- | ---: | ---: |
| Native direct-sky Y | 0.06998 | 0.11731 |
| Cycles direct-sky Y | 0.06882 | 0.11433 |
| Direct-sky signed bias | +1.68% | +2.61% |
| Normalized absolute direct-sky error | 8.52% | 3.15% |
| Normalized absolute difference from packed CPU projection | 0.0344% | 0.0294% |
| Total diffuse indirect signed bias against Cycles | +40.83% | +26.56% |

The Cycles direct-sky comparison also uses its sun-off direct bake, which permits direct contributions from emissive geometry. The runtime direct-sky calculation contains only the exterior sky.

The shader leaves the original skin albedo, normal map, material roughness, IOR, specular intensity and vertex color intact. Direct skin, reflection and G-buffer samples were recorded before substituting the white receiver. World-space hashes for both deformed steering hands agree across cameras. Each hand contains 2,225 vertices and three bones. Against the earlier station baseline, the skin albedo matched exactly in both views. That baseline predates the accepted collar and gauge changes. Exact same-bundle visual controls are a separate check.

## Why total diffuse still misses

The existing field supplies the following bounced light to those unit receivers. Reconstructing the normal production field on CPU reproduces the native bounce component within 0.056% normalized absolute error in V5 and 0.054% in V7. The Cycles sun-off control retains the sky and authored emitters, including the dashboard. The hardware estimate uses sky and sunlight from the street field. The field independently quantizes sky-only and combined lighting, so subtraction estimates the sunlight-driven contribution.

| Linear Y | V5 native field | V5 Cycles | V7 native field | V7 Cycles |
| --- | ---: | ---: | ---: | ---: |
| Street sky / Cycles sky and authored emitters | 0.02291 | 0.00787 | 0.02622 | 0.01377 |
| Bounce driven by direct sun | 0.02024 | 0.00362 | 0.03444 | 0.01252 |

The field represents the street surrounding the vehicle. Energy returned by the materials inside the cabin depends on the openings, nearby surfaces and their orientation. The street sky term exceeds even the combined sun-off reference at both receiver regions. Subtracting the sun-off reference from the sun-on reference isolates the solar contribution while cancelling authored emission. An emitter-only control can resolve the remaining source split.

The test had one draw for the original head with **one extra uint32x4 vertex attribute**. Four WGSL unpack operations recover its eight IEEE half coefficients. This preserves the 16-byte stride with the installed Three.js WebGPU backend. Hardware cost and live changing illumination between the two measured route positions remain open. The two regional lighting arrays contain 192 bytes of numerical RGB data or 256 bytes with GPU padding.

The [native receipt](media/cabin-street/whole-head-native-noon.json.gz) contains all 36 original receiver pixels, material and posed hand fingerprints, linear AOV returns, source and bundle checksums and both reference seeds. The isolated native test source was `1686b7c196458d96219b5d37ac713ce6c2c7002f`, with bundle SHA-256 `d4c77a8e5b93776b9a14ffdcfe183bb1218da0b9e4422962f3088ed46de3bcc8`. An explicit fixture switch enabled the trial.

