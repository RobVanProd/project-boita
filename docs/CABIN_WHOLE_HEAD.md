# Whole-head daylight through the moving driver's cabin

The production scene supplies a single sky estimate and diffuse bounce at the skin. At the two registered vehicle positions, a directional calculation can distinguish light admitted by each window and light blocked by the roof, dashboard, body, glasses and head. This experiment isolates **direct sky**. Its reference traces the actual street outside the cabin. The production first-bounce excess remains an independent open issue.

## Complete head

The current crewneck, photographic scalp, both approved 2,225-vertex skinned hands, spectacles and car glazing were present. Source geometry is `ef9e9b3`. The 72 registered receiver locations map to the same physical skin within 1.24 µm. The photographic normal map sampled at the triangle corners yields a mean error of 1.04° after interpolation, with a 2.67° 95th percentile and 9.83° maximum against the native G-buffer normal.

The trace launches 4,096 cosine-weighted rays at each of 9,223 distinct position/normal/UV combinations, for 37,777,408 paths. Its car-local scene contains 246,751 opaque triangles, 9,888 clear window triangles and 22 tinted spectacle triangles. Paths branch at clear glass using two-polarization sheet reflectance and transmit 23% through each spectacle layer. Upward exits are projected into 512 angular sectors at the four window centres. Original matched source states cover the station and return heading at 42 and 101.5 seconds. The transfer freezes the moving subject geometry at 42 seconds.

The existing geometry expands to **53,052** vertices for its ordinary draw. Eight binary16 values occupy **848,832 GPU attribute bytes**, across two vec4 attributes. The accepted trial evaluates separate left and right sets of eight lighting vectors at each vertex. The resulting RGB interpolates across the existing triangles. Sixteen shared RGB vectors carry **192 bytes of numerical data**. A vec3 array padded to 16-byte slots occupies **256 bytes** in a GPU uniform buffer. The native experiment also has an enable scalar.

## What failed

| Complete-head compression | Worst registered normalized absolute Y error |
| --- | ---: |
| All 2,048 angular coefficients, no compression | 6.74% |
| Single rank-eight angular basis | 20.65% |
| Same basis with nonnegative RGB output constrained over the full head | 12.00% |
| Nonnegative matrix factorization | 21.91% |
| Area-weighted complete head | 11.42% |
| One regional basis fitted to broad and narrow model emitters | 10.47% |
| Separate left/right bases fitted to raw angular bins | 10.33% |
| Separate left/right bases fitted to broad and narrow model emitters | **9.74%** |

The 104-vertex pilot passed the two camera positions with 8.88% error after constraining its RGB values. Fitting the full head exposed the single-basis failures. All fits, including additional area and mass weightings, are recorded in the [CPU measurements](media/cabin-street/whole-head-cpu.json.gz).

## Registered results

The two bases each use the same fixed geometry-only family of 64 emitter directions and cosine exponents 2, 16 and 128. Neither the reference images nor their measured samples enter this training. Each illumination's two sets of shared coefficients are fit against the uncompressed head response to the measured exterior. Normalized inequality constraints preserve nonnegative RGB down to nearly occluded vertices. The lowest output channel on the full geometry is exactly zero.

| Sky | V5 station | V7 station | V5 return | V7 return |
| --- | ---: | ---: | ---: | ---: |
| Noon | 7.86% | 5.21% | 9.65% | 5.74% |
| Overcast | 7.94% | 2.47% | 6.53% | 4.86% |
| Sunset | 8.05% | 4.23% | 9.74% | 5.31% |

Values above are normalized absolute luminance errors against the registered path calculation at the actual pixel positions. Worst signed bias is +4.41%. Independent full-street Cycles noon measurements give **8.52%** absolute error and **+1.71%** bias in V5, and **3.16%** absolute error and **+2.64%** bias in V7.

A separate geometry-only seed chose 512 triangle centroids, excluding all registered pixel triangles. Across the six light states the largest compression error against full vertex transfer was 3.80% there, 3.84% on the 402 midline-crossing triangles, and 4.26% over all vertices. These are compression checks against the same uncompressed angular representation. Only the two station noon views have independent Cycles measurements here.

## Reproduction

Use the registered native recipe, four window origins and exterior visibility arrays from the earlier [window-position study](CABIN_WINDOW_POSITIONS.md). The scripts require NumPy, SciPy, Pillow and embreex. Geometry and private fleet originals stay on the workstation. Run the exporter in a checkout of the source revision above that includes the measurement scripts.

```powershell
$registered = Join-Path $study 'bench/results/cabin-street-registered/street-registration.json'
$panes = Join-Path $study 'bench/results/cabin-panes/external-42.json'
$plans = Join-Path $study 'bench/results/cabin-spatial'
$root = 'bench/results/cabin-whole'
$script = 'bench/transport/cabin-aperture'
$env:OPENBLAS_NUM_THREADS = '1'
node --import tsx "$script/whole-shell.mjs" "$root/shell" $registered
python "$script/whole-register.py" "$root/shell" $registered public/assets/driver/Infinite-Level_02_Tangent_SmoothUV.jpg "$root/registration.json" --source ef9e9b3
python "$script/whole-transfer.py" "$root/shell" "$root/registration.json" $registered $panes "$root/full.npy"
python "$script/whole-score.py" "$root/registration.json" $registered $study $plans "$root/full.npy" "$root/single.json" --alternative constrained
python "$script/whole-palettes.py" "$root/registration.json" $registered $study $plans "$root/full.npy" "$root/shell" "$root/double.json" --prior common
```

This supports a bounded hardware experiment at the two sampled vehicle positions. The ordinary skin, first-bounce term, specular response, other body parts and steering grip must be checked in the native results. A continuous moving source still requires measured exterior lighting between those positions.
