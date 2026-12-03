# Registered cabin bounce controls

This protocol separates the excess diffuse bounce measured at the station. The matched original Cycles sun-off control contains sky and authored emission. The ordinary street field supplies separate sky and solar terms while omitting local cabin geometry. The two extra controls below preserve the pose, glazing, geometry, HDR calibration, exposure, receiver normals and seed pairs used for the original result. This is an experiment registration. Its completion requires measured output.

## Inputs and observables

- Use the 16 V5 and 20 V7 registered skin receivers at t = 42 s, noon. Use the released geometry state and poses archived with the original matched reference, including both steering hands and tinted spectacle lenses.
- Require the original 12,355,727-triangle world. Blend SHA-256 is `bc7216fa573f8804647f49f74ed6b2d24f9d4af5c42bba88a230c02572280d4c`. Posed donor manifest SHA-256 is `1cd1ee15d9f7911403d2e1771dabfabca2ef7813ed2313d77a08d9cf493e57f2`.
- Retain both old random seeds 17 and 83, 1,024 samples, the .35 mm ray offset, three receiver positions per skin point and eight allowed bounces. Record per-seed, per-sample scene-linear RGB and Rec.709 luminance.
- The existing [native experiment and measurements](CABIN_NATIVE_DAYLIGHT.md) provide the ordinary skin AOVs, unit diffuse channels and independently reconstructed street field.

### Source control

Turn the environment and directional sun off while preserving the original dashboard, lamps, material emission and any other scene lights. Record direct and indirect diffuse returns independently. Subtract the resulting direct return from the original sun-off direct reference before assessing native direct sky. Similarly subtract emitter-only indirect from the sun-off indirect return to measure sky-driven bounce. Report the uncertainty from both seeds and retain signed deltas. The original solar increment is the difference between sun-on and sun-off indirect at fixed authored emission.

### Opaque hero absorption

The donor selection covers 62 objects belonging to the hero and precisely 31 opaque source materials. Both clear-glass material families and the tinted spectacles retain their original optical closures. Replace only the opaque hero BSDFs with absorbing closures. Preserve their original emission inputs, including mapped emission and the strength of the dashboard, turn signals, tail lights and head lights. All original blockers, dimensions, street foliage and other vehicles remain present.

Rebake the sun-off direct, sun-off indirect, sun-on indirect and emitter-only controls. Measure the radiance returning without a reflection from an opaque hero surface. The difference from the intact case measures paths involving at least one opaque vehicle or occupant interaction. That class includes exterior bodywork. A later interior-only control would be required to assign separate amounts to upholstery, occupants and exterior paint.

The direct control should reproduce the intact sun-off direct return to within Monte Carlo uncertainty. Record and inspect the per-seed and per-receiver discrepancies before interpreting the bounce split. Do not clamp subtractions or fit a global brightness multiplier. If path classes disagree more than the replicate uncertainty permits, inspect the source and visibility changes before proposing a shading correction.

## Reproduction

Use a separate output directory, the original shared world and its adjacent generated sky sidecars. Both jobs use background Blender on CPU. The source-selection and syntax checks can be run without opening the world.

```powershell
$script = 'bench/transport/cabin-aperture/cycles-receivers.py'
$common = @('--world',$world,'--registration',$registered,'--samples','1024','--seeds','17','83','--threads','2')
& $blender -b -P $script -- street $emissionDirectory @common --components emitters-direct emitters-indirect
& $blender -b -P $script -- street $blackDirectory @common --absorb-opaque-hero $donorManifest --components sky bounce bounce-with-sun emitters-direct emitters-indirect
python bench/transport/cabin-aperture/score-bounce-control.py $originalReference $emissionDirectory $blackDirectory $outputJSON
```

The controls operate on the in-memory copy of the verified world. Every output is separately named and preserves the world, material and seed fingerprints for comparison.

## Backend and memory registration

The first CPU attempt started with 7.71 GiB of available system commit. The process reached 6.76 GiB private during import and acceleration setup. The guard stopped it at 0.98 GiB of remaining commit, before any bake completed. This records a workstation resource limit.

The CPU compact path requests the static, compact hierarchy with spatial splits disabled, two process threads and no interactive undo. It preserves the frozen source geometry, material graphs and sampling. Require at least 9 GiB of available commit before the full CPU world. The alternative uses the dedicated RX 7800 XT alone through Cycles HIP. Require 7 GiB of available system commit and 12 GiB physical RAM before a full HIP run. Run exclusively. Stop the private process if either live availability falls below 1 GiB. These are separate start thresholds. Actual peak storage and remaining headroom must accompany any completed result.

The lightweight HIP fixture uses two fixed seeds, 17 and 83, and 16,384 samples per receiver. Retain scene-linear per-channel values. The existing normal, sky and solar controls require an absolute error of at most 0.003. The following additional controls require at most 0.006 absolute error in each channel.

| Known condition | Expected outgoing radiance for a unit receiver |
| --- | --- |
| Unit white upper sky, one horizontal IOR 1.5 clear sheet and a black lower floor | 0.8509383 in each channel |
| Same pane plus a neutral layer transmitting 0.23 | 0.1957158 in each channel |
| Downward receiver, diffuse floor with albedo 0.4 under uniform sky radiance 0.3 | 0.12 in each channel |
| Downward receiver with an absorbing floor | Zero |
| Emitting disk normal to the receiver, radius equal to distance, red/green/blue radiances 0.2/0.4/0.6 | 0.1, 0.2, 0.3 |
| Same disk after the hero-absorption material operation | 0.1, 0.2, 0.3 |

The clear-sheet result is the cosine-weighted hemispherical integral of both polarizations. The disk subtends a projected solid-angle fraction of one half. Each fixture uses native Cycles baking and the same receiver chart creation as the full world.

Only proceed to source attribution on HIP if the intact station also agrees with the original CPU run. For each of V5 and V7, compare the means of both 1,024-spp seeds at all registered skin points. Require direct sun-off normalized absolute error ≤3% and absolute signed bias ≤2%. For sun-off and sun-on bounce, require normalized absolute error ≤8% and absolute bias ≤5%. The original CPU seeds differed by 1.35–3.09% per view for direct returns and 6.65–10.60% for bounced returns. These bounds address backend agreement and sampling variability separately from the scene quality gate.

### Measured backend preflight

The seven analytic conditions passed at both seeds on the dedicated RX 7800 XT under Blender 5.2 Cycles HIP. Across 14 returns the largest absolute channel error was **0.000175**. The clear sheet was within 0.000015 of 0.8509383. The neutral filter and sheet combined were within 0.000002 of 0.1957158. The absorbing floor returned exactly zero. The disk retained the same result after the hero material absorption operation at each seed. The job ran for 5.7 seconds, peaked at 1.45 GiB of private process memory and retained at least 5.27 GiB of available system commit.

The staged intact HIP import then started with 7.66 GiB available commit and 14.49 GiB available RAM. The guard stopped Blender after 21.96 seconds, at 0.95 GiB of remaining commit and 10.29 GiB of free physical RAM. Blender held 5.10 GiB private at that sample. No full-world component completed, so backend equivalence, emitter subtraction and the opaque-hero ablation have no representative result. The difference between process-private allocation and total system commit also limits what can be attributed to Blender heap use alone.

The [analytic results and memory samples](media/cabin-street/reference-backend-check.json.gz) retain every RGB receiver result, selected hardware, expected values, Blender version, and both guarded import outcomes. Reproduce the small suite through the provided wrapper. It changes no production assets.

```powershell
& $blender --background --factory-startup -t 2 --python-exit-code 1 --python bench/transport/cabin-aperture/analytic-suite.py -- $tinyOutput --device HIP
```
