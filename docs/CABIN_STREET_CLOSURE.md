# Daylight reaching the seated driver

On the registered noon street, diffuse indirect light at the driver's head is too strong from both directions. The side samples receive 89% as much indirect light as the frontal samples in WebGPU. In the path-traced street, they receive 57%. All 36 sampled points have positive errors. The test measures scene-linear light at the skin before the windshield, display transform and skin reflectance affect the image. [Ordinary production frames and twelve-case registration](CABIN_STREET_TRANSPORT.md)

| Camera and skin samples | WebGPU sky | Cycles sky | WebGPU bounce | Cycles bounce | WebGPU indirect | Cycles indirect | Mean bias / normalized absolute error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| V5 side, 16 | 0.16960 | 0.06882 | 0.04313 | 0.01150 | 0.21273 | 0.08032 | +164.85% / 164.85% |
| V7 front, 20 | 0.17936 | 0.11433 | 0.06066 | 0.02629 | 0.24002 | 0.14063 | +70.68% / 70.68% |

Each value is mean Rec.709 luminance at the registered receivers. The two independent Cycles seeds returned total indirect means of 0.07986 and 0.08078 in V5, and 0.14000 and 0.14125 in V7. Cycles may attribute sky reflected through glazing to an indirect path. The total therefore makes a stronger comparison than either component on its own. [Per-seed results and receiver error](media/cabin-street/closure.json)

## Geometry, materials and checks

The ordinary hardware reference uses production commit `ed73a172881c608efd596c00f3d323b45a15834b`, 1920 × 1080 High, at 42 seconds. A temporary unit-white diffuse material on the head retains the production directional-lighting hook, original normal map, pose and shadow reception. The probe verifies white albedo to 0.001 and the normal channels against the ordinary material to 0.002. Zeroing the baked bounce scale isolates the native sky channel. The receiver check also caught an initial test material that retained the beard's vertex tint. [Native readbacks](media/cabin-street/unit-readbacks.zip)

Blender Cycles 5.2.1 reads the frozen noon street, original posed cabin and exterior, eight diffuse/glossy bounces, original cutout foliage, measured HDR sky, clouds and sun. The archive contains 12,355,727 secondary triangle instances plus the primary oak. Five original glass surfaces use the parallel-sheet, two-polarization clear-glass response at IOR 1.5. The world and lighting hashes are embedded in each receipt. The translated material closures and surface charts approximate the production shaders. Water, launch, birds and additional residents are outside the registered export. The captures preserve this release's seated driver and hand pose.

Each Cycles receiver is a 70-micrometre-radius triangle offset 0.35 mm along the geometric normal. Its shading normal comes from the actual native receiver pixel. Three corners per receiver were averaged at 1,024 samples per corner for each of two seeds. A separate analytic scene exercises a uniform red sky and directional green sun, including a tilted shading normal clipped by the geometric hemisphere. The largest channel error was 0.00035 at 2,048 samples. [Raw Cycles receipts and analytic check](media/cabin-street/cycles-noon.zip)

We also muted only the leaf diffuse-transmission closures while preserving foliage geometry and cutout gaps. With the sun disabled, the paired decreases in sky-driven diffuse bounce were 0.00123 and 0.00127 at V5, and 0.00121 and 0.00130 at V7. This isolates that particular transport path. Separately, actual leaf cutouts materially affect direct visibility of the sky through the windows. [Angular visibility control](CABIN_STREET_FOLIAGE.md)

## Next experiment

At this pose an overall cabin-light multiplier would preserve the excessive side-to-front ratio. Test a cabin-local directional response at the driver. Evaluate radiance arriving outside each window along the directions admitted by the glazing, pillars and roof, then integrate that light over each receiver's shading normal. Estimate light returned by dashboard and interior surfaces separately. Use the already registered opposite heading at 101.5 seconds and the other two sky conditions to test whether the correction generalizes. Ten of the twelve native cases still need matched path-traced transport. Direct sunlight on the skin and the complete photographic image remain separate checks.

## Reproduce

Run the production and CPU registration steps in the twelve-case study first. Set `$world` to the generated noon world directory with its checked geometry and HDR sidecars, `$blender` to the Blender executable and `$registration` to the final native-registered street recipe. The source and bundle hashes are the two identifiers recorded in the native study. The compact archives contain no fleet geometry or texture source files.

```powershell
node bench/transport/cabin-aperture/street-capture.mjs $production $registration bench/results/cabin-street-unit $sourceCommit $bundle station-noon unit
& $blender -b --factory-startup -t 1 --python-exit-code 1 -P bench/transport/cabin-aperture/cycles-receivers.py -- analytic bench/results/cabin-cycles-analytic --samples 2048 --threads 1 --seeds 17
& $blender -b --factory-startup -t 2 --python-exit-code 1 -P bench/transport/cabin-aperture/cycles-receivers.py -- street bench/results/cabin-cycles-current --world $world --registration $registration --public public --samples 1024 --threads 2 --seeds 17 83 --components sky bounce-with-sun bounce leaf-transmission-off
python bench/transport/cabin-aperture/compare-unit.py bench/results/cabin-street-unit bench/results/cabin-cycles-current/comparison.json --cycles bench/results/cabin-cycles-current
```

## Opposite-heading traffic registration

A CPU replay reproduces all 421 traffic surfaces and material identities from the native street export at 42 seconds. The reconstructed local positions and both skinned normal buffers match at float32 precision. The largest world-matrix element difference is 8.21 × 10⁻¹³. On the return passage at 101.5 seconds, 292 of those surfaces change world transform. The optional last argument to the registration tool writes the two private pose sets, including separate skinned positions and normals. This supplies the traffic input for a return-heading reference. Exterior vegetation and lighting still need their matching phases. [Registration counts, tolerances and private-file fingerprints](media/cabin-street/traffic-registration.json)

```powershell
node --import tsx bench/transport/cabin-aperture/street-register.mjs bench/results/cabin-dynamic $privateFleet 0 bench/results/cabin-native $noonDonorDirectory
```
