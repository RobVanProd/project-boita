# How the photographed BIOTA oak handles light

The backlit trunk loses detail in both renderers, but the real-time trunk is darker. Across 7,849 registered wood pixels, mean scene-linear luminance is 0.0089 in WebGPU and 0.0167 in Cycles. The corresponding albedos are 0.0656 and 0.0654. This isolates a lighting discrepancy in addition to the sparse, angular scaffold shared by both images.

![Authored oak, direct light, indirect light, AO disabled and Cycles under three lighting conditions](media/oak/oak-light.jpg)

A follow-up isolates the effect of the street field by baking the same tree and neutral ground traced in Cycles. [Matched light and resolved leaf measurements](OAK_MATCHED_LIGHT.md)

## Bark, leaves and ambient occlusion

The table uses the mid-distance camera and the same 18%-reflectance neutral ground. Front and back use opposite camera positions around the same noon sun. Overcast uses the backlit camera. Each row uses visible bark pixels at least one pixel inside an agreed Cycles material boundary. Percentages compare mean WebGPU luminance to the mean of two independent Cycles renders.

| Lighting | Bark pixels | Matched Cycles Y | Authored WebGPU Y | Error | Screen AO disabled | Stock bark error | Neutral bark error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Backlit noon | 7,849 | 0.01674 | 0.00889 | −46.9% | 0.00945 | −7.8% | −9.6% |
| Front-lit noon | 7,435 | 0.04921 | 0.04227 | −14.1% | 0.04330 | +20.7% | +18.8% |
| Overcast | 7,825 | 0.01907 | 0.01203 | −36.9% | 0.01270 | +23.3% | +19.4% |

**Stock bark** keeps the original base-color texture, vertex color, roughness, geometry and wind on the specimen and uses Three.js standard PBR without the street's directional probe hook. Backlit indirect diffuse Y increases from 0.00497 to 0.01254 while direct Y stays at 0.00087. Removing that hook improves this view and overlights the other two. The visualized directional visibility continues to report the same world field in both modes, even where the stock material bypasses it.

**Neutral bark** uses flat 0.18 linear reflectance, unit roughness, ordinary PBR, and the same mesh. It has its own matched Cycles runs. Its error follows the stock control. The 256 × 256 authored bark texture and the tree's vertex tint materially reduce intrinsic brightness, but both renderers agree closely on the resulting authored albedo. The tube UVs repeat every 0.97 local metres along a limb and once around its circumference. The vertical scale is 1.229, giving about 1.19 m per repeat on upright wood. The texture supplies color detail only. The bark has no normal, bump or roughness texture. Front light on the neutral fork reveals the same tube junctions.

**Screen AO disabled** sets only the production SSGI occlusion strength to zero. Diffuse bounce and all other lighting remain active. The resulting bark increase is 0.00056 in backlight, about 7% of the original 0.00786 luminance deficit. The shaded leaf interiors remain 43% below Cycles under backlighting and 74% below in overcast, even with photographed geometry and reverse-side irradiance enabled. Leaf cutout filtering, the different transmission models and narrow pixel footprints make their discrepancy harder to attribute to one cause. The full CSV includes leaf and bark masks, direct and indirect buffers, both material controls and paired-seed differences. [Measurements](media/oak/oak-measurements.csv)

![Original bark, stock bark and neutral grey controls with corresponding unlit and visibility frames](media/oak/oak-controls.jpg)

## Geometry and motion

The station tree contains 281,400 photographed blades on 562,800 leaf triangles and 204,268 wood triangles, including the twig network. The noon mesh audit found zero collapsed triangles or UV triangles. On 312 wood triangles (0.049% of wood surface area), the face winding and mean of the three vertex normals point into opposing hemispheres. These triangles lie on the pre-existing skeleton above 6.07 m world elevation. All 562,800 blade triangles and all appended wood shoots passed this orientation test.

The close view retains an unblended, sharply defined attachment between trunk and scaffold limbs. At mid distance, several thin laterals meet the canopy at abrupt angles. The complete crown divides into high and low clusters separated by large gaps. The same branch cuts and spacing are visible in the Cycles reference. Their silhouettes set a limit on what changes to bark shading can accomplish.

![Three camera distances on the photographed station tree, captured at native 1080p](media/oak/oak-structure.jpg)

The orbit follows the fork through 0.992 radians while the production wind clock advances from 42.000 to 46.958 seconds. The published video contains 120 decoded VP9 frames at 1920 × 1080 over 5.000 seconds, one per sampled camera and wind pose. All neighboring frames differ. The encoder submitted these poses offline at fixed simulation times. A separate real-time presentation recording retained 109 frames in 4.986 seconds, with a maximum encoded interval of 557 ms. Camera positions, target, FOV and phase are preserved for replay. [Native 1080p orbit](media/oak/oak-orbit.webm) · [Camera and wind samples](media/oak/oak-orbit.csv)

## Measurement scope

The frozen renderer source was `851d91f8e799b18e0b012d5a073c44ef350fe91c`. The native diagnostic bundle SHA-256 was `247b480eaf9560eda683abe0d729132de8c9f637f5ce23e7a74554acef9a749e`. The two noon cameras share the byte-identical world-space geometry `5d722fbd12c594625c56d6a2f4e3ce1de51b732d3b7d1213da6430a67717fd76`. Overcast has its own numerical positions because the wind strength at time 42 increases from 0.5 to 0.9. The source maps and topology match across every condition.

The native scene isolates the tree and a neutral ground plane under its original HDR sky and sun. The authored shader retains the street's precomputed directional field. Cycles traces the isolated surroundings, including its real shadows and ground bounce. The results measure the combined effect of renderer approximation and this difference in lighting context. They do not calibrate a correction for the complete street. The photographed leaf geometry, UVs, normals, vertex pigment, map bytes and planted transform were exported from this specimen. Cycles uses a translucent leaf closure with an independent approximation to tissue transmission. Sampled alpha coverage and normal-map filtering can also differ.

Blender 5.2.1 Cycles traced 48 samples per pixel for each of seeds 17 and 83 with eight path bounces, unclamped radiance, no denoiser and the spatial cloud filter. All 12 reference EXRs use the 320 × 180 sensor. The two numerical seed means for authored bark differ by at most 0.000086 Y. The native comparison averages 12 screen-space phases before display. The same exposure and ACES transform generate the comparison columns. The ordinary structural stills are native 1920 × 1080 after 64 settled frames.

## Reproduction

After building the study, [open the interactive oak](http://127.0.0.1:4173/oak-study/inspect.html). The controls switch among the frozen cameras, lighting configurations, bark materials, screen AO and native diagnostic buffers.

Run from the repository root with Chrome hardware WebGPU, Blender Cycles and Python with NumPy and Pillow. The motion export uses Chrome WebCodecs VP9. FFmpeg and ffprobe on PATH remux and verify the native sequence. Keep the loopback preview open in a separate terminal. Generated geometry, floating buffers and EXRs are written below the ignored results directory.

```powershell
npm ci
npm run build
node bench/transport/oak-study-build.mjs
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

```powershell
$oak = 'bench/results/transport/oak-validation'
$preview = 'http://127.0.0.1:4173/oak-study/'
node bench/transport/oak-study-capture.mjs $preview $oak data
node bench/transport/oak-study-capture.mjs $preview $oak motion
node bench/transport/oak-study-capture.mjs $preview $oak orbit back
python bench/transport/oak-study-reference.py $oak
python bench/transport/oak-study-score.py $oak "$oak/review"
```
