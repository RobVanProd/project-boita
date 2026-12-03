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
