# Headlamp reflection on the coupe paint

**The measured green finish was rejected for the production coupe.** It reproduced the intended headlamp response in the native renderer and removed the near-white center. The surrounding pale band widened, and daylight reflections lost contrast. The released teal paint remains in use. [Three registered native comparisons](#native-night-and-daylight-result)

The following lamp illuminates a curved panel on the teal Car Concept coupe. Its bright band crosses a surface that turns by nearly 30° relative to the mirror-reflection direction over a 160 × 42 pixel region. At the closest 45 samples to a mirror reflection, the measured native return averaged 39.09 in scene-linear luminance. Beyond 24° it averaged 0.098. The light remained at its original position and intensity throughout this material study. [Registered headlamp study](NIGHT_HEADLAMP_PHOTOMETRY.md) · [Scene-linear measurements](media/hero-paint/retrofit.json)

![Recorded night chase with the rear-panel patch and an equal-exposure comparison of isolated headlamp light](media/hero-paint/cpu-comparison.jpg)

## Independent paint measurements

We evaluated three measured metallic finishes from the MERL BRDF database at the light and viewing directions of 1,680 native samples. All 1,680 rays hit the original `carconcept-Paint 1 Carmine` material. The light and view directions differed by 14.93–17.53°. Captured shading normals were 0.43° from the independently ray-intersected interpolated mesh normal at the median, and 1.18° at p99. Half-float positions and frame registration limit geometric comparisons to centimetre scale. Using the shipped roughness, metalness and normalized tint reproduced the native mean base-specular and clearcoat returns within 0.24% and 1.49% respectively. Pixelwise absolute error normalized by native return was 2.08% and 7.93%. This supports using the geometric normal for the coating and the measured shading normal for the substrate. [Native samples and geometry witnesses](media/hero-paint/native-samples.npz) · [MERL authors and dataset](https://zenodo.org/records/8101681)

| Paint response with the same incident light | Mean relative to released paint | Mean return at 0–2° | Mean at 8–12° | Mean at 24–30° |
| --- | ---: | ---: | ---: | ---: |
| Released, native direct-light readback | 100% | 39.09 | 0.592 | 0.098 |
| Green metallic paint | 21.2% | 1.72 | 0.554 | 0.053 |
| Green metallic paint 2 | 28.3% | 15.24 | 0.134 | 0.010 |
| Blue metallic paint | 15.5% | 1.34 | 0.398 | 0.025 |

The glossy second green sample concentrates light more tightly than the released paint after normalizing for its darker response at 24–30°. The first green and blue samples have broader lobes. This is a comparison with independently measured finishes. The coupe has no identified physical specimen or measured paint formulation. Each replacement represents a choice of finish. The measurements alone cannot establish which finish the car should have.

## Candidate and falsifiable test

The private candidate keeps the existing teal base colour and normal map. Only the named hero body paint changes. We fitted relative angular response for each sample using 360 independent half-vector, difference-angle and azimuth combinations. The registered chase spans difference angles 7.47–8.76°. Its directions were excluded from fitting; the training difference angles were 2°, 15°, 22°, 30°, 40° and 50°. Each measurement was normalized to its own 25° response before fitting to separate angular shape from absolute pigmentation.

The first green sample has the nearest measured 24–30° absolute response of these three. Its off-camera fit gives base roughness 0.50709, metalness 0.93661, clearcoat weight 0.63573 and coat roughness 0.37308. The released material uses 0.27, 0.65, 1.0 and 0.14. On held-out native directions, the median multiplicative angular-shape error against this swatch moved from 71.2% to 9.9%. This comparison uses each finish's 24–30° median as its shoulder anchor. The fitted lobe gives 36.7% of the original mean headlamp return, 7.6% of its center band below 2°, and 105.6% of its median shoulder at 24–30°. The glossier green control fit gives 98.5% of the released regional mean. [All three withheld angular fits and parameters](media/hero-paint/cross-validation.json) · [Fit implementation](../bench/transport/paint-study/fit.py)

At the current 0.96 ACES exposure, the isolated following headlamp placed 237 of 1,680 released pixels at 245 or higher in all three 8-bit sRGB channels. The fitted green model predicts zero. Median brightest-channel intensity rises from 168 to 211, so an appropriate daylight holdout must also check whether the broader lobe washes out the body. The earlier photometry capture included 269 near-white samples with other lights, indirect transport, temporal processing and bloom. The matched release repeat below measured 273. These display projections are CPU predictions for the following light alone. [Equal-exposure display calculations](media/hero-paint/display-comparison.json)

The native test uses the frozen 1080p night chase and the same camera at noon, then an overcast three-quarter view aimed at the original panel. Source position and power, camera matrix, time, asset geometry, fleet and exposure must match within each pair. A useful candidate must reduce the registered night core while retaining a readable highlight and body curvature at both daylight angles. An unchanged adjacent-road direct buffer checks that the change stayed on the car. Global exposure changes and headlamp power changes are outside this test.

## Reproduction

Matusik, Pfister, Brand and McMillan measured the MERL BRDF database for *A Data-Driven Reflectance Model* (2003). The three sampled material tables are external inputs. Their authors' release record contains the license and official reader, including the nonlinear half-angle binning and RGB scales. The local download helper retrieves the publicly hosted individual files from the first author's MIT mirror. The repository contains native scene measurements, the fit, and derived summaries. [MERL release and license](https://zenodo.org/records/8101681) · [Author-hosted material files](https://people.csail.mit.edu/wojciech/BRDFDatabase/brdfs/)

```powershell
$env:BIOTA_PAINT_STUDY = Join-Path $PWD 'bench/results/paint-study'
python bench/transport/paint-study/get-inputs.py
python bench/transport/paint-study/compare.py
python bench/transport/paint-study/fit.py
```

## Native night and daylight result

The control was the ordinary `a705d6f` build with the licensed street fleet. The isolated `a944a96` candidate changed only four properties on the hero paint. Each case used the same native AMD RDNA 3 WebGPU renderer, internal 1920 × 1080, simulation time 42 s, source transforms, camera projection, and weather/exposure within its pair. Both sides rendered 48 settling frames before the image. At night, turning off only the following headlamp yielded its direct contribution. All 1,680 original paint samples were retained in each view and the paired albedo and normals matched bit for bit. [Isolated source patch](media/hero-paint/candidate.patch) · [Native comparison and module hashes](media/hero-paint/native-comparison.json)

![Detail from each original 1080p frame, with the released material at left and private comparative finish at right](media/hero-paint/paired-paint.jpg)

| Measured outcome on the same body patch | Released teal | Private fit |
| --- | ---: | ---: |
| Night mean direct luminance from the follower | 2.549 | 0.929 |
| Night pixels with every sRGB channel ≥245 | 273 | 0 |
| Night pixels with every sRGB channel ≥230 | 423 | 363 |
| Night pixels with every sRGB channel ≥200 | 605 | 735 |
| Noon median sRGB, R/G/B | 23 / 43 / 52 | 18 / 38 / 44 |
| Noon environment-reflection p99, scene-linear | 0.1098 | 0.0744 |
| Overcast quarter-view median sRGB, R/G/B | 27 / 45 / 47 | 21 / 40 / 43 |
| Overcast quarter-view environment-reflection p99 | 0.0713 | 0.0653 |

The native follower return was 36.4% of the released mean, close to the independent CPU prediction of 36.7%. All 912 neighboring road samples retained exactly their original direct-light values. The lower reflection peaks flattened the bright passenger-side contour at noon and weakened the reflected edge along the bumper under the overcast sky. At night, 130 additional panel samples crossed the lower 200-per-channel threshold. Eliminating clipped pixels alone failed the appearance criterion. This comparison identifies an angular material contribution and leaves the broad night band unresolved. It did not test geometric shadows from the following vehicle's lamps. [Raw lossless crops, receiver buffers and camera records](media/hero-paint/native-surface-reads.zip) · [Full-frame capture hashes](media/hero-paint/native-files.json)

| Full-frame previews | Released | Private fit |
| --- | --- | --- |
| Night | [Chase](media/hero-paint/control-night.webp) | [Chase](media/hero-paint/candidate-night.webp) |
| Noon | [Chase](media/hero-paint/control-noon.webp) | [Chase](media/hero-paint/candidate-noon.webp) |
| Overcast | [Quarter view](media/hero-paint/control-overcast-quarter.webp) | [Quarter view](media/hero-paint/candidate-overcast-quarter.webp) |

The score can be reproduced by extracting the receiver archive into a local results directory, then running `python bench/transport/paint-study/score-native.py RESULT/control RESULT/candidate RESULT/score`. The lossless crops include every scored pixel. To capture a new pair, run the recorder once per build with its local URL, output folder, expected bundle digest, exact source commit, and `docs/media/hero-paint/fixture.json.gz` in that order. [Capture script](../bench/transport/paint-study/capture.mjs) · [Scoring script](../bench/transport/paint-study/score-native.py)

## An independent measured coating control

On the current coastal build's 64-frame night settle, the fixed rear-panel rectangle averages 218.405 in display luma and 39.76% of its pixels reach 235. The fixed emblem window averages 63.395. The night panel therefore remains a visible issue after the wet-street changes. This window and the 1,680 registered paint receivers answer different questions. The windows measure the completed image, whereas the receivers isolate the following lamp.

The EPFL Realistic Graphics Lab's isotropic iridescent paints supply an additional measured angular control. On the same archived 1,680 native receiver directions, the first coating returns 47.7% of the released paint's mean. Its 0–2° return is 32.69–32.87 across two acquisitions, versus 39.09 for the released model. Its 8–12° return is 0.138–0.143, versus 0.592. The different second coating reaches 20.59 and 0.533 in those same bands. Two independently measured coatings can therefore reduce the central highlight and the shoulder by substantially different amounts under the same light. The archive uses older geometry and light readbacks, with comparisons to the latest render limited to the fixed screen windows above. [Measured materials and terms](https://rgl.epfl.ch/pages/lab/material-database) · [Native direction inputs and earlier measurements](media/hero-paint/native-samples.npz) · [Measured receiver response and data digests](media/hero-paint/rgl-results.json)

The loader uses linear sRGB values. The reconstruction divides out its cosine-weighted response before applying the archived illumination on the geometric normal. Weighted reciprocity errors are 6.85–10.81% across the three files. The two measurements of the first coating provide a repeatability check, and the other coating provides a distinct lobe. These are optically measured samples of other finishes. The current coupe still needs a held-out test of its daylight panel shape alongside the dark road. [Official loader](https://github.com/rgl-epfl/brdf-loader) · [Evaluation code](../bench/transport/paint-study/compare-rgl.py)

### Opaque night-scene projection

The archived native output lets us isolate the following headlamp while retaining the other light already present on the rear of the coupe. Subtract its measured contribution at each paint sample, add the response of a measured coating at the same directions and irradiance, then apply the pinned Three.js exposure and display transfer. The adjacent road retains its original linear output at all 912 samples. Global exposure controls use the same headlamp and road measurements. [Captured native inputs](media/hero-paint/native-surface-reads.zip) · [Projection, exact display counts and input hashes](media/hero-paint/rgl-opaque-recomposition.json)

| Projected control | Rear median display luma | Rear samples with all channels at least 200 | Rear samples with all channels at least 245 | Road median display luma |
| --- | ---: | ---: | ---: | ---: |
| Released paint and 0.96 exposure | 164.77 | 542 | 239 | 90.65 |
| Released paint and 0.70 exposure | 141.88 | 465 | 196 | 71.59 |
| Released paint and 0.50 exposure | 117.03 | 391 | 146 | 54.38 |
| First measured coating and 0.96 exposure | 102.84 | 171 | 51 | 90.65 |
| Second measured coating and 0.96 exposure | 165.46 | 431 | 108 | 90.65 |

In this opaque-buffer projection, the second coating removes 55% of the near-white samples while keeping the median panel code and reducing the broader bright region. The 0.50 exposure control darkens the road median by 40% and retains more near-white panel samples. The actual rendered control has 273 near-white samples versus the projection's 239. The projection omits later temporal, atmospheric and bloom effects. Only the follower's contribution uses the measured coating. A production material changes response to every light and reflection. Use the second coating for a native prototype and include both previously registered daylight views before changing the released finish.

### Reproduction of the measured control

Use a local directory at `bench/results/night-calibration`. Clone the linked loader there as `loader` and check out `c9ea6f9f8a5fae7135cd359d29c50302a8a3b9ab`. Download the RGB tables named `irid_flake_paint1`, `irid_flake_paint1_fine` and `irid_flake_paint2` from the measured materials page. Save each with the same base name and a `.bsdf` extension. Check their SHA-256 values against the result.

```powershell
$study = 'bench/results/night-calibration'
g++ -std=c++17 -O2 "-I$study/loader" bench/transport/paint-study/evaluate-rgl.cpp -o "$study/evaluate.exe"
python bench/transport/paint-study/compare-rgl.py
```
