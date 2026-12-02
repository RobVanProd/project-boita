# Material and light transport study

The study uses the existing service-yard road and surrounding planting. The public checkout includes the BIOTA work pickup. The original measured vehicle captures used the locally installed City Sample pickup. The fixed physical camera sits at (−28.2, 5.2, −21.4) m, looks toward (−47, 3.35, −30.3) m and has a vertical field of view of 44°. The primary geometry extends 20 m along the road. Both renderers use the same metre scale, cut triangles and 320 × 180 sensor. Time is fixed at 42 s. Noon, sunset, overcast and wet use their authored sun angle and sky. Their display exposures are 0.92, 0.95, 1.0 and 1.0 respectively.

## Ten-metre roadside laboratory

From the repository root, build both the street and the lab. To include the optional photographed oak, build the additional route before starting the preview.

```powershell
npm ci
npm run build
npm run build:lab
npm run build:lab -- --oak-optics
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open `http://127.0.0.1:4173/lab/` in Chrome with hardware WebGPU. Open `/lab-oak-optics/?labView=canopy&oak=scans-backlit` on the same server for the photographed specimen. Street mode keeps the original world around the station. Cutaway mode shows the primary geometry sent to Cycles. The surveyed strip extends from z = −26.8 to −16.8 m, with both trees retained from trunk to crown. Each camera and weather setting has its own URL. The twelve original chart patches have specified scene-linear sRGB reflectances. The spheres provide an 18% diffuse target and a polished conductor with 93% reflectance and 0.055 roughness.

From the repository root, export the cutaway camera, texture maps, weather and native floating-point passes, then render it in Cycles. Run capture commands in a second terminal while the preview is running. For offline references use Python 3.11+, NumPy, Pillow and Blender with Cycles. Put Blender on PATH or pass its executable to `render.py --blender`.

```powershell
$env:BIOTA_LAB_VIEW='overview'
node bench/transport/capture.mjs http://127.0.0.1:4173/lab bench/results/transport/road-lab/input noon sunset overcast wet
python bench/transport/render.py bench/results/transport/road-lab/input bench/results/transport/road-lab/reference --samples 256 --threads 6 --cloud-spatial
```

Use `pickup`, `verge`, `seam`, `canopy`, or `chart` in place of `overview` for closer inspection. The Cycles and WebGPU comparisons use common scene-linear values before exposure. Street mode includes scenery outside the measured area. In cutaway mode the engine's precomputed indirect field and reflection capture still include surrounding buildings and planting. An offline render restricted to the cutaway measures the effect of that lighting-context difference along with the real-time approximation. Vehicle alternatives are local private assets and require their corresponding manifest entries.

The native fleet capture and selector use installed models. The public default is the BIOTA work pickup. The standard City Sample installation replaces that vehicle. Its close-detail shell also requires the standard City model. The Switchboard pickup and sedan can be installed separately using the [private conversion procedure](SWITCHBOARD.md). At the seam camera, the leaf-litter control isolates deposits on the original pavement and graded soil. For a same-camera set of vehicle frames use the following command.

```powershell
node bench/transport/lab-fleet.mjs http://127.0.0.1:4173/lab/ bench/results/transport/road-lab/vehicle-grid noon sunset overcast wet
```

For the street oak, `scans` selects the individual photographed blades and `scans-backlit` adds skylight transmitted through those same blades. The optional build uses the same tree, planting, time and meshes in both selections. Capture the street and canopy cameras under all four skies with the native WebGPU renderer.

```powershell
node bench/transport/capture-integrated-canopy.mjs http://127.0.0.1:4173 bench/results/transport/road-lab/integrated-canopy
python bench/transport/integrated-canopy-report.py bench/results/transport/road-lab/integrated-canopy
```

A wider secondary-ray comparison uses an uncut survey of the same street at time 42. Export each weather into an empty directory on the same build as its primary fixture. The optional fourth argument to the exporter requires an exact JavaScript bundle SHA-256. The survey writes geometry, material and texture data locally and can consume several gigabytes. The primary geometry stays camera-visible. Surveyed scenery contributes shadows, indirect light and reflections.

```powershell
$r = 'bench/results/transport/road-lab'
node bench/transport/export-surround.mjs http://127.0.0.1:4173/lab/ "$r/noon-surround" noon
python bench/transport/render.py "$r/input" "$r/world-reference" --weather noon --samples 256 --cloud-spatial --secondary-donors "$r/noon-surround"
```

## Reproduce the matched images

Run the private build from the repository root. Keep this process open while running the second block. The regular preview includes the diagnostic selector. The private build also exposes the fixture exporter on loopback.

```powershell
node bench/transport/serve.mjs bench/results/transport/reference-app 5254
```

```powershell
$env:BIOTA_TRANSPORT_AUTHORED_TANGENTS='1'
node bench/transport/capture.mjs http://127.0.0.1:5254 bench/results/transport/reference-input noon sunset overcast wet
python bench/transport/render.py bench/results/transport/reference-input bench/results/transport/reference-output --samples 1024 --threads 8 --cloud-spatial
```

Chrome with hardware WebGPU, Python with NumPy and Pillow, and Blender with Cycles are required. For the motion-comparison script, install opencv-python and FFmpeg. The CPU reference uses two independent random seeds and eight bounces. Render logs record sample count, Blender version, elapsed time and lighting bounds. The capture records the bundle digest, triangle payload, textures, UV transforms, material parameters, camera and weather. Reproducing the original City Sample measurements requires the same locally incorporated City assets. A public-only capture has different primary geometry, and its own Cycles exports provide its matching reference.

The fixture clips existing triangles against a common world-space box. It samples the procedural road, repair patches, concrete, soil and turf shaders into physically registered atlases for Cycles. Leaf cutouts retain their UVs. Vehicles retain the authored tangent-frame handedness. The CPU shadow filter samples the same projected weather texture as the live sun. The reference sky reconstructs the same hemispherical photo radiance seen by WebGPU. The primary image uses a matching perspective projection. The geometry hash guards equivalent comparisons between renderer variants.

## Read the diagnostics

Open **Diagnostics → Render buffer** in the running project or add `?buffer=roughness` to a scene URL. Albedo is linear, before subtracting metal from the diffuse term. World normals include the live normal maps and use signed XYZ. Roughness includes footprint filtering. Direct light includes the diffuse and specular sun response. Indirect shows the diffuse light that survives local occlusion plus the first reflected diffuse bounce. Reflections contain environment specular, including clear coat. Sky visibility uses the directional world-space field. The raw transfer format is top-down little-endian RGBA float32.

The property and lobe views use the nearest opaque or alpha-tested material. Separate beauty images preserve the transparent windshields or exclude them for checking the lighting sum. The full linear composite includes screen-space bounce. The comparison removes atmospheric extinction, display exposure, bloom and temporal resolve from both inputs. The public-world stills and motion captures retain the full image pipeline.

## Interpret the comparisons

Relative RGB RMS divides the root mean squared scene-linear difference by the root mean squared reference radiance within the same mask. Mean luminance bias records a separate signed quantity. Independent sample seeds estimate the reference noise. Single-pixel silhouette and material boundaries are excluded from the surface-interior masks. The reference capture preserves the physical material roughness. WebGPU broadens unresolved highlights using its pixel footprint, so an effective roughness discrepancy can be legitimate.

World-space irradiance uses six directional transfer lobes over a regular grid. It evaluates blocked sky and a diffuse first-hit return with the current light and weather. The screen-space correction samples a shorter neighbourhood and applies its occlusion to the material's diffuse indirect term. Metallic and transmissive surfaces can still reflect nearby scenery. Local reflections project finite geometry into the service-yard volume, filter according to roughness and blend into the distant environment at its boundary.

Three controls reproduce the last road corrections in isolation. Keep the same camera, time, weather and exposure when switching them.

| Query | Comparison |
|---|---|
| `skyVisibility=legacy` | Applies the full-hemisphere escape fraction to the incoming sky. The current calculation weights escape by the directions from which the sky emits light. |
| `roadReflections=off` | Omits the contribution of vehicle geometry to wet pavement reflections. Use the wet preset and inspect both the truck footprint and the open lane. |
| `wallShadow=legacy` | Uses the cascaded shadow map alone on the workshop. The current receiver also integrates the sunlit and shaded areas of the measured siding lips within each pixel. |

The public and fixture images answer different questions. The public camera sees the whole coast. In the cropped fixture, production reflection and irradiance caches can still contain scenery beyond the camera-visible cut. Cycles traces the supplied scene, including optional secondary-ray controls. Paired reference metrics, matched camera motion and the ten owner-supplied images each cover a different part of the visual assessment.

The build matrix, native GPU timestamps and motion checks are described in [Public-world comparison](WORLD_REVIEW.md).


## Reproduce the secondary-ray checks

The examples below name the retained private joined package. Its exported textures, full baked materials, references and historical build outputs are local inputs and are excluded from Git. The same commands accept a fresh fixture export. Install the optional Embree Python bindings in the analysis environment to run the shadow-ray comparison. The generated mask archive contains top-down Boolean arrays for sun-blocked pavement and ideal reflected rays that meet the truck.

```powershell
$r = 'bench/results/transport'
python bench/transport/shadow_rays.py "$r/joined-runtime/wet" "$r/shadow-audit/wet.json" --reference "$r/joined-reference/wet"
python bench/transport/render.py "$r/joined-runtime" "$r/noon-rim-front" --weather noon --samples 16384 --cloud-spatial --crop-pixels 50 155 85 180
python bench/transport/render.py "$r/joined-runtime" "$r/noon-rim-back" --weather noon --samples 16384 --cloud-spatial --crop-pixels 185 132 205 156
python bench/transport/secondary_score.py "$r/joined-runtime/noon" "$r/joined-reference/noon" "$r/noon-rim-front/noon" "$r/noon-rim-back/noon" --rim-only --runtime "$r/joined-runtime/noon/beauty-composite.f32" --output "$r/final-scores/rim-high-spp-joined-runtime.json"
```

Camera rays and their shadow rays intersect the exported opaque triangles. The shadow comparison checks direct light separately from local diffuse and reflected radiance. The Cycles and GPU surface property comparison uses pixels where both independent path-tracing seeds report zero intervening transparent sheets. The opaque lighting closure remains defined on every covered runtime pixel. A guard export uses `BIOTA_TRANSPORT_SURROUND=1`; pass that package to the Cycles script with `--surround` to keep guard geometry visible to secondary rays while retaining the original camera intersections.

## Compare an integrated renderer update

The following commands assume retained historical fixture archives, two seed renders and an instrumented build served at the example port. These inputs live under the ignored results directory. The recorded scene and Cycles EXRs can be reused when its primary arrays, camera, weather and intrinsic materials still match. The hardware readback runs all 12 linear layers in each weather context. The temporal pass opens a separate fresh production page per weather, then integrates 64 frames at the same camera. This avoids changing its jitter/resolve history through diagnostic rendering. It checks the physical beauty for a successful first draw, rejects nonfinite channels and records the exact application hash. The scorer verifies the conflicting input channels explicitly if the mesh or material signature changes.

```powershell
$r = 'bench/results/transport'
$env:BIOTA_TRANSPORT_AUTHORED_TANGENTS = '1'
$env:BIOTA_TRANSPORT_READBACK_ONLY = '1'
$env:BIOTA_TRANSPORT_MATCH = "$r/joined-runtime"
node bench/transport/capture.mjs http://127.0.0.1:5352 "$r/combined-runtime" noon sunset overcast wet
node bench/transport/temporal-fixture.mjs http://127.0.0.1:5352 "$r/joined-runtime" "$r/combined-resolved" noon sunset overcast wet
python bench/transport/combined_score.py $r
python bench/transport/review.py "$r/world-before" "$r/world-combined" "$r/combined-runtime" "$r/joined-reference" "$r/review" --resolved "$r/combined-resolved"
```

## Check rim filtering during camera motion

Run the moving-camera capture against two private fixture builds using the same frozen noon geometry and intrinsic materials. Each capture uses 16 poses and records both a single-sample image and a 4 × 4 supersampled image averaged in scene-linear light. The scorer traces the same camera rays into the exported opaque triangles, restricts the comparison to rim interiors, and reports spatial error and frame-to-frame difference error against both supersampled controls. The Python scorer requires NumPy and Embree's Python bindings (`embreex`).

```powershell
node bench/transport/wheel-motion.mjs http://127.0.0.1:5374 "$r/joined-runtime/noon" "$r/previous-wheel"
node bench/transport/wheel-motion.mjs http://127.0.0.1:5373 "$r/joined-runtime/noon" "$r/candidate-wheel"
python bench/transport/wheel_motion_score.py "$r/joined-runtime/noon" "$r/previous-wheel" "$r/candidate-wheel" "$r/wheel-motion.json"
```
