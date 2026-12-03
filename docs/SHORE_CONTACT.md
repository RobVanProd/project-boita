# Water contact at the graded beach

From standing height, the previous shoreline had a long orange strip at noon that turned nearly black under the wet sky. At the same screen positions, the rendered ocean surface was roughly 6.6 cm above the rendered sand. The water shader discarded every fragment farther than 8 cm landward of the nominal coastline. The beach geometry followed its own grade and could dip below sea level well inland of that line.

![The previous and surveyed shoreline under noon light, with the near edge enlarged](media/shore-contact/tideline-noon.jpg)

![The same registered shore before and after under the wet sky](media/shore-contact/tideline-wet.jpg)

## How much water was missing

Independent barycentric sampling of the submitted terrain triangles and the two displaced ocean triangles per grid cell found approximately **685 m²** of submerged sand outside the old mask along the 570 m breaker reach. The widest excluded section was 3.55 m across and the deepest was 23 cm. The numerical survey used 5 cm cross-shore spacing and 20 cm alongshore spacing. Projected counts include potential surface coverage behind foreground objects.

The fixed near-left region below is the band specified in the scoring script. The noon test selects pixels where red exceeds blue by 38 levels on an 8-bit scale. The wet test selects pixels whose three channels sum to less than 210. Both tests used the original 1920 × 1080 captures.

| Near-left edge | Previous | Revised |
| --- | ---: | ---: |
| Orange pixels at noon | 5,252 | 8 |
| Dark pixels under the wet sky | 4,970 | 2 |

Of the original selected samples, 5,220 at noon and 4,934 in wet weather fell inside the projected coverage gap. A separate small ochre area next to the stone remains visible. Its median sand elevation is about 5 cm above the wave surface. [Per-camera settings, registration and measurements](media/shore-contact/measurements.json)

## Geometry, optics and foam

The water material samples a 25 cm grid of elevations rasterized from the existing adaptive terrain triangles. The grid is a 159 × 2,561 single-channel half-float texture. In this reach, optical travel starts with the water surface height minus the surveyed bed elevation. The opaque beach depth and displaced water triangles determine the visible intersection. A broad inland guard keeps the ocean out of inland depressions. The shader blends back to the offshore depth model between 4 and 8 m seaward, and to the earlier coast treatment between 295 and 315 m alongshore in either direction.

The foam ribbon now starts from the first mean-sea-level contact encountered from open water at each of its 351 alongshore samples. Its crest-driven travel, wind and attachment heights still follow the production wave mesh. This is a mean shoreline with animated wash. The study does not simulate tides, mass-conserving run-up or sediment transport.

Both captures use the native AMD RDNA 3 adapter at High, with identical standing camera, lens, simulation time, sunlight, sky, wind, exposure and display transform across each pair. The same far-coast camera and V4 noon/night boat views also completed with the private vehicle fleet loaded. Mean RGB differences in the V4 controls were 0.234 and 0.018 levels respectively on an 8-bit scale. The integrated shader also retains the old 2 cm numerical floor in distant water outside the surveyed strip. The isolated native comparison used source revision `0e67e2f` and the candidate built with only the shoreline revision. Timing and independent photographic review are separate evaluations.

## Reproduce

Start baseline and candidate production previews with the local asset set. Run the capture for each, replacing the URL, output directory and full served module digest. The two sets of standing captures, far-coast and ordinary V4 controls can share a single output directory per build.

```powershell
$env:BIOTA_ADDITIONAL_POSES='bench/transport/shore-contact-poses.json'
node bench/transport/holdout-capture.mjs $url $output $sha tideline-noon tideline-wet coast still-V4-noon still-V4-night
node --import tsx bench/transport/shore-contact-audit.ts bench/results/control/holdouts.json bench/results/shore-geometry
python bench/transport/shore-contact-score.py bench/results/control bench/results/candidate bench/results/control bench/results/shore-geometry bench/results/shore-review
node --import tsx --test tests/shore-bed.test.ts tests/water-optics.test.ts
```

The regression test rays intersect the actual submitted triangles. It checks R16F height samples to a millimetre at sampled grid centres, the sea-connected contour at eight cross sections, the submerged strip and the adjacent emergent sand. Between sample centres the optical data use bilinear interpolation; the visible contact still uses the triangle depth test.

## Scanned stone at the standing shoreline

At the same eye height and light, the former smooth boulder has an eroded lip, broken sides and an uneven top. Three CC0 scans occupy the existing 186 stone locations. Poly Haven’s Coast Rocks 05 supplies the 44 largest outcrops. Rock 07 and Rock 09 supply the smaller stones. The registered upper and middle rows show noon and wet overcast. The aerial crop exposes the repeated shape of neighboring large outcrops. The stone shader also shares its roughness map across weather conditions.

![Registered noon and wet shoreline with the original and scanned stones, followed by the aerial crop](media/tidal-stones/tideline-detail.jpg)

The reduced limestone retained 94.8–99.0% silhouette intersection-over-union against the original 771,724-triangle scan across five directions. It uses 1,921 triangles per instance. All 15 source files match the provider’s MD5 values and the pinned SHA-256 values. [Whole registered frames and elevated crop](media/tidal-stones/shoreline-stones.jpg) · [Source files](../assets/tidal-stone-sources.json) · [Mesh and frame measurements](media/tidal-stones/measurements.json)

The production irradiance volume includes 147 stone instances within its sampling bounds. In a second experiment the browser held the renderer, stone geometry, textures, cameras and weather fixed while only the baked field and its manifest changed. The fixed rock-and-grass crop darkened by 5.37 display codes at noon and 7.74 under wet overcast. The unobstructed sky crops changed by under 0.003 code on average. These are 8-bit display-space checks of the updated contact lighting. [Control rectangles, image hashes and volume changes](media/tidal-stones/field.json) · [Ordinary and windshield native openings](media/tidal-stones/preview.json)

To reproduce, download the three pinned glTF packages and their associated files into folders named for each model. Run `node scripts/pack-tidal-stones.mjs <source-directory>`, then `node --import tsx scripts/bake-irradiance.ts`. Build each revision independently. Set `BIOTA_ADDITIONAL_POSES=bench/transport/tidal-stone-poses.json` and capture `path-scale-noon tideline-noon tideline-wet coast` with `bench/transport/holdout-capture.mjs`. Run `bench/transport/stone-silhouettes.py` and `bench/transport/compare-tidal-stones.py` to regenerate the scoring tables and images.
