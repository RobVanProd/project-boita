# Lighting a vehicle seen through a windshield reflection

At a newly exposed part of a vehicle, the windshield renderer used diffuse sunlight plus a hemisphere lamp. The ordinary atmosphere sets that lamp to zero because its photographed sky already supplies ambient light. A secondary ray could therefore find a panel facing away from the sun and return black. Where the reflected camera already saw the surface, the original shaded capture supplied its colour.

The curved ray now returns the distance to the hit, interpolated world normal, linear base colour and diffuse fraction. If the capture misses that point, the renderer evaluates the street's filtered sky at the surface normal, weights it by local sky visibility, and adds the diffuse bounce sampled at the hit position. It applies the material's scalar and blue-channel metallic factors to this diffuse contribution. Unlit materials retain their authored colour. The windshield's two-interface Fresnel response and static street reflection keep their existing inputs.

## A matte surface illuminated by its surroundings

The test placed an 18% neutral, fully rough card three metres from the production pane. It removed direct light on the card and kept the noon street, exposure, sky and baked bounce fixed. The first pass recorded the card's full material response with the reflected camera. The second emptied only that camera's capture while leaving its geometry in the ray tracer. A CPU ray intersected the plane at each eligible sample. Samples needed to be inside the card, covered by the ray pass and within 4 cm of the original captured depth. All 313 screen positions and all 313 reference luminances matched between the previous and revised builds.

| Scene-linear measurement | Previous | Revised | Shaded card |
| --- | ---: | ---: | ---: |
| Mean luminance | 0 | 0.02923665 | 0.02923738 |
| Sum of absolute errors divided by summed reference luminance | 100% | 0.0612% | â€” |

With the direct lamp disabled, a fully metallic control returned zero diffuse light. Applying a metallic texture with blue value 128/255 gave 49.804% of the dielectric response, matching its remaining diffuse fraction. The captures used native 1920 Ã— 1080 WebGPU on the AMD RDNA 3 workstation. [Capture settings and linear summaries](media/windshield-diffuse/gray-card.json) Â· [Every registered pixel](media/windshield-diffuse/gray-card.csv)

The 25-pose moving-vehicle registration also passed with this shader. It recovered all 5,701 visible donor samples, including 2,129 along the edges, with zero false detections. The 32-frame close-pose sample recorded median active GPU pass time of 5.96 ms and CPU submission of 1.10 ms for the reflection work. These timings cover that pose and those passes only. [Counts, timings and build fingerprint](media/windshield-diffuse/visibility.json)

This is a comparison against the ordinary renderer's shaded material under the same lighting. The test does not establish absolute agreement with measured real-world paint. Direct shadowing, glossy reflections in the reflected panel itself, and the fraction of the ordinary drive using fallback shading remain separate questions.

## Reproduction

Build the registered fixture using the [existing instructions](WINDSHIELD_RAY_VISIBILITY.md#reproduce). On the earlier renderer, apply only the two fixture script changes so the same card is available. Serve each build on loopback, then run the capture with its URL and a different output directory for each version.

```powershell
node bench/transport/capture-windshield-registered.mjs $url $output diffuse-card
python bench/transport/score-reflected-card.py $previous $candidate docs/media/windshield-diffuse
```
