# Lighting a vehicle seen through a windshield reflection

At a newly exposed part of a vehicle, the windshield renderer used diffuse sunlight plus a hemisphere lamp. The ordinary atmosphere sets that lamp to zero because its photographed sky already supplies ambient light. A secondary ray could therefore find a panel facing away from the sun and return black. Where the reflected camera already saw the surface, the original shaded capture supplied its colour.

The curved ray now returns the distance to the hit, interpolated world normal, linear base colour and diffuse fraction. If the capture misses that point, the renderer evaluates the street's filtered sky at the surface normal, weights it by local sky visibility, and adds the diffuse bounce sampled at the hit position. It applies the material's scalar and blue-channel metallic factors to this diffuse contribution. Unlit materials retain their authored colour. The windshield's two-interface Fresnel response and static street reflection keep their existing inputs.

## A matte surface illuminated by its surroundings

The test placed an 18% neutral, fully rough card three metres from the production pane. It removed direct light on the card and kept the noon street, exposure, sky and baked bounce fixed. The first pass recorded the card's full material response with the reflected camera. The second emptied only that camera's capture while leaving its geometry in the ray tracer. A CPU ray intersected the plane at each eligible sample. Samples needed to be inside the card, covered by the ray pass and within 4 cm of the original captured depth. All 313 screen positions and all 313 reference luminances matched between the previous and revised builds.

| Scene-linear measurement | Previous | Revised | Shaded card |
| --- | ---: | ---: | ---: |
| Mean luminance | 0 | 0.02923665 | 0.02923738 |
| Sum of absolute errors divided by summed reference luminance | 100% | 0.0612% | — |

With the direct lamp disabled, a fully metallic control returned zero diffuse light. Applying a metallic texture with blue value 128/255 gave 49.804% of the dielectric response, matching its remaining diffuse fraction. The captures used native 1920 × 1080 WebGPU on the AMD RDNA 3 workstation. [Capture settings and linear summaries](media/windshield-diffuse/gray-card.json) · [Every registered pixel](media/windshield-diffuse/gray-card.csv)

The 25-pose moving-vehicle registration also passed with this shader. It recovered all 5,701 visible donor samples, including 2,129 along the edges, with zero false detections. The 32-frame close-pose sample recorded median active GPU pass time of 5.96 ms and CPU submission of 1.10 ms for the reflection work. These timings cover that pose and those passes only. [Counts, timings and build fingerprint](media/windshield-diffuse/visibility.json)

This is a comparison against the ordinary renderer's shaded material under the same lighting. The test does not establish absolute agreement with measured real-world paint. Direct shadowing, glossy reflections in the reflected panel itself, and the fraction of the ordinary drive using fallback shading remain separate questions.

## Matched cabin views and cost

![Two registered cabin views with the old and revised lighting, matched within each row](media/windshield-diffuse/registered-windshields.jpg)

The change in the complete glass image is subtle. At donor-hit pixels across nine paired captures, the mean absolute change was 0.35–0.67 levels on an 8-bit display. Even the static-reflection controls differed by 0.25–0.55 levels between the two recordings. The isolated card supports the lighting correction more strongly than these compressed beauty images. In the same 32-frame close-view timing sequence, the previous and revised builds measured 4.85 and 5.96 ms of median active GPU work. CPU submission measured 1.40 and 1.10 ms. The additional 1.11 ms of GPU work at this near-glass pose remains relevant to the full-route budget. [Both timing series and per-view differences](media/windshield-diffuse/matched-cost.json)

## Cost after shading only the closest donor

The first implementation decoded a normal and sampled the material each time traversal found a closer triangle. Some of those triangles were subsequently hidden by another vehicle panel or a static object. The revised loop tests the alpha cutout wherever coverage requires it, keeps the address and barycentric coordinates of the nearest visible triangle, and shades that surface once. A blocked ray exits without shading the hidden vehicle.

Across three 32-frame runs at the same moving close pose, median active reflection-pass times were 5.90, 5.96 and 5.96 ms before this change and 4.39, 4.52 and 4.52 ms afterward. All 313 gray-card, metal and metal-map readbacks matched exactly between the two implementations. These are measurements of the reflection passes on the RX 7800 XT. The complete native drive has a separate frame-pacing gate. [All six timing trials and build fingerprints](media/windshield-diffuse/nearest-cost.json)

## Reproduction

Build the registered fixture using the [existing instructions](WINDSHIELD_RAY_VISIBILITY.md#reproduce). On the earlier renderer, apply only the two fixture script changes so the same card is available. Serve each build on loopback, then run the capture with its URL and a different output directory for each version.

```powershell
node bench/transport/capture-windshield-registered.mjs $url $output diffuse-card
node bench/transport/capture-windshield-registered.mjs $url $output shading-cost
python bench/transport/score-reflected-card.py $previous $candidate docs/media/windshield-diffuse
```

## Ordinary workstation preview

The unmodified workstation URL opened the harbor at sunset (V3, high quality) on native WebGPU at 1920 × 1080. Runtime diagnostics identified clean revision `924945a`, the AMD RDNA 3 adapter and the installed City Sample fleet. The browser and application reported zero loading or rendering errors. This entry includes both the windshield change and the [shoreline contact repair](SHORE_CONTACT.md).

The promotion installed the new JavaScript module before switching the ordinary index. All seven installed City Sample payloads matched their pre-promotion hashes. All 13 archived study links retained their query string and fragment in browser navigation, and all 207 files in the archive retained their hashes. The archived study renderers were checked at the entry-page and script level. [Deployment hashes, routes and native runtime diagnostics](media/windshield-diffuse/preview.json)
