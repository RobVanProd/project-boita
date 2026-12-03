# Window position and angular resolution in cabin daylight

## Frozen comparison

Use all 36 registered anatomical receivers at 42 s and on the opposing 101.5 s passage, under noon, overcast and sunset. Keep the driver’s released glasses at 0.77 opacity and retain the independent opaque rigid street and deformed foliage masks. The target is the full per-path upward direct-sky contour with eyewear. The earlier study measured 5.39% and 3.62% normalized absolute errors against the independent Cycles noon receivers for those side and frontal contours. The other ten cases have geometric reference paths. [Eyewear and registered reference](CABIN_DIRECTIONAL_SKY_TEST.md)

The four comparisons below hold different parts of the calculation fixed.

1. **Full path.** Keep each actual ray’s exit point, direction, optical throughput, receiver and sampled sky.
2. **Spatial change alone.** Keep the direction precisely unchanged and move the exit origin to an authored window sample. Test the four original centres, one centre on each physical pane and 2 × 2, 3 × 3 and 5 × 5 area partitions per pane. Each new point is a real triangle centroid nearest the area-weighted mean of its partition. Surface labels and principal axes come only from the glass geometry. The rear side-glass mesh splits into two physical panes.
3. **Angular change alone.** Keep each actual exit point and replace the external radiance at its exact bearing with the hemispherical sector mean. Compare 128, 512 and 2,048 sectors. The independent 8,192-direction grid provides 16 stratified external samples per ray for the first two sizes and all four samples for the finest size. This estimates sector integration at the original exit point; the finite quadrature is part of its measured error.
4. **Spatial and angular changes together.** Measure independent exterior radiance on the 8,192-direction grid at every registered window sample. Use all 64, 16 or four exterior samples per sector. Evaluate both the source-42-second receiver transfer held fixed on the reverse passage and the current pose’s independently constructed weights. Evaluate full transfer and ranks four and eight using only the original geometric transfer when fitting the frozen cases. No weather, target receiver values or Cycles data participate in the factorization.

For an eligible representation every one of the twelve cases must have at most 10% mean signed error magnitude, at most 10% normalized absolute error, and nonnegative receiver radiance. The opposite heading was already known to be the hardest case from the previous experiment. A new held road position, whole-face rendering, a temporal test and native cost are necessary before using the method in the production High profile. The full actual-path result, positional controls and computationally costly offline representations cannot establish real-time feasibility.

## Results at the registered points

Angular resolution explains the largest error in the previous sweep. With the exact window exit fixed, averaging incoming directions into 128 sectors produces **16.67%** normalized absolute error on the return-side noon contour. Keeping those actual directions and moving the origins to the four original pane centres produces **5.19%** in the same case. Using 512 sectors drops the direction-only error there to **7.71%**. All 196,608 decisions from the previous four-window quadrature reproduced exactly. Every identified window impact agrees with the authored glazing triangles within 2.18 micrometres. One return ray escapes without crossing glass. [All controls and 540 case/configuration records](media/cabin-street/window-positions.json.gz)

| Isolated change | Largest contour error over twelve cases |
| --- | ---: |
| Original four centres, exact directions | 5.19% |
| One area-weighted point per physical pane, exact directions | 8.66% |
| 2 × 2, 3 × 3 and 5 × 5 surface partitions, exact directions | 8.37%, 5.58%, 5.96% |
| Actual origins, 128, 512 and 2,048 angular sectors | 16.67%, 7.71%, 6.63% |

The 5 × 5 partition reduces the median displacement of a ray origin from about 34 cm to 15 cm. It helps the hard return-side noon case, where the origin-only error falls to 3.14%. Increasing the number of window positions made no consistent improvement across all twelve cases.

### Candidate for an isolated hardware test

Keeping the **four original windows** and **512 angular sectors**, the frozen full matrix gives 6.93% worst contour error. Eight coefficients per skin point give 9.56% with positive RGB values everywhere measured. This ranking uses the predeclared luminance criterion. Red-channel absolute error reaches 11.31% at V5 noon, green reaches 9.50% and blue 7.30%. The calculation uses binary16 receiver coefficients and float32 shared RGB illumination. The result includes the glasses and uses the same geometry-only basis at both vehicle headings and in every weather. [All twelve RGB checks, including the matched Cycles controls](media/cabin-street/window-rgb.json.gz)

| Frozen eight-factor result | V5 side, 42 s | V7 front, 42 s | V5 side, 101.5 s | V7 front, 101.5 s |
| --- | ---: | ---: | ---: | ---: |
| Noon normalized absolute error | 9.56% | 6.68% | 8.10% | 7.51% |
| Overcast | 4.99% | 3.14% | 6.03% | 6.87% |
| Sunset | 6.58% | 2.97% | 6.15% | 6.58% |

Against the independent registered **Cycles noon** reference, the eight-factor approximation has 8.07% absolute error at V5 and 4.94% at V7. Its signed biases there are +4.64% and +3.50%. The other ten numbers compare against the full geometric path reference. The candidate isolates direct sky. The previously measured diffuse-bounce excess on skin remains open.

The eight shared RGB values occupy 96 bytes per light update. Two half-float four-channel attributes across the original scan’s 9,279 vertex slots would occupy 148,464 bytes. These counts cover the head attributes and uniform payload alone. This 36-point study touched 402 of the 2,048 possible window/direction pairs. An eight-factor basis for a complete head must learn the angular support of every rendered area, including regions outside these samples. Test the interpolated result at the original pixel positions after packing, with the production neck, scalp, glasses, clothing and hands in place. Runtime cost, route interpolation and whole-head appearance remain unverified.

## Reproduction

Use the private registered paths, the four-window quadrature and the repaired noon donor archive from the preceding cabin study. These commands operate on CPU. The three trace phases retain their outputs locally. Each public receipt contains radiometry and summary counts only.

```powershell
python bench/transport/cabin-aperture/pane-spatial.py plan $registered $panes $donors $donorReceipt $plans
node --import tsx bench/transport/cabin-aperture/street-register.mjs $recipe $privateFleet 0 $native - "spatial=$plans"
python bench/transport/cabin-aperture/pane-spatial.py trace $registered $plans $donors $donorReceipt
python bench/transport/cabin-aperture/pane-spatial.py score $registered $plans $hits docs/media/cabin-street bench/results/cabin-spatial-result.json
python bench/transport/cabin-aperture/pane-rgb.py $registered $plans $hits docs/media/cabin-street bench/results/cabin-spatial-rgb.json --weights bench/results/cabin-spatial-basis.npz
```
