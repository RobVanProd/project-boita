# Working skipper on the six-metre launch

The stern-quarter view used to show an orange oval, separate shoulder balls and a smooth head. The seated operator now has a continuous forearm, hands folded around the offset helm, a scanned face, a close haircut and a flotation vest fitted over a work shirt. The head still scans to port and starboard and counters hull pitch and roll. The helm is fixed in the launch frame on both builds.

![Same stern-quarter camera before and after](media/launch-skipper/stern-quarter.jpg)

## Seeing the change

| Registered view | Comparison |
| --- | --- |
| Ordinary stern quarter at noon | [Whole boat](media/launch-skipper/stern-quarter.jpg) · [Seat and operator crop](media/launch-skipper/stern-quarter-detail.jpg) |
| Rear of the seated operator at noon | [Same view on both builds](media/launch-skipper/operator-quarter.jpg) · [Hair, vest and arms](media/launch-skipper/operator-quarter-detail.jpg) |
| Forward quarter and helm at noon | [Whole cockpit](media/launch-skipper/operator-helm.jpg) · [Face and hand crop](media/launch-skipper/operator-helm-detail.jpg) |
| Same rear camera in overcast light | [Whole cockpit](media/launch-skipper/operator-quarter-overcast.jpg) · [Detail crop](media/launch-skipper/operator-quarter-overcast-detail.jpg) |
| Six-second moving stern quarter | [Native 1080p recording](media/launch-skipper/stern-turn.mp4) · [Registration and timing](media/launch-skipper/registration.json) |

The boat reference looks down from far above the launch. At that distance it establishes the scale of an operator aboard the boat. The close review uses the project’s own forward and rear cameras to inspect skin, garments and wheel contact. The daylight and low-sun vehicle originals also informed the silhouette and shaded exposure review. Lighting and subject placement differ in those photographs.

## Fit and materials

The Infinite-Realities Lee Perry-Smith scan supplies the facial geometry, photographed skin colour, tangent-space normals and specular map. The original scan was captured with eyes closed. The skipper wears smoked glasses that curve from the bridge to the ears. A short salt-and-pepper haircut follows the head UVs around the temples and the nape. Its lossless colour map preserves the decoded facial pixels outside the haircut and unused UV gutters. [Attribution and source files](ASSET_LICENSES.md) · [Rebuild the hair texture](../scripts/build-skipper-skin.py)

The broken arm joints are replaced by the existing CC0 MakeHuman arm topology and skin. The upper arms reach from the slightly offset shoulders through different elbow heights. The hand pose closes around the indexed triangles of the launch’s tilted 28 mm helm tube. The trouser underside follows the flat cushion and its rounded front edge. Both shoes reach the cockpit floor. The sleeved shirt, bound flotation panels, shoulder yoke, cap and peak have their own geometry under the same sun and sky as the boat. [Seat and helm checks](../tests/skipper.test.ts)

Across both hands the nearest sampled vertex on each digit is 0.72–0.85 mm from the wheel surface. None of 3,422 digit vertices or 5,912 digit-triangle centroids penetrated the helm in this sampling. The regression also checks contact at both extremes of the ordinary head turn. [Distances per digit](media/launch-skipper/contact.json) · [Measurement source](../bench/transport/score-skipper-contact.mjs)

## Release scope and cost

The paired 1920 × 1080 stills use the native AMD RDNA 3 WebGPU backend and the high production profile with all ten City vehicle instances. Simulation time is 42 seconds. Camera and projection, weather, sun, wind, exposure and output transform match in each pair. The V4 hull matrix, rigid boat mesh list, lens and camera pose also match. The source for the isolated comparison starts from the published e1 coastal renderer. Main subsequently acquired separate coastal and cabin rendering changes. [Camera coordinates](../bench/transport/skipper-poses.json) · [Registration checks](../bench/transport/score-skipper.py)

The operator adds geometry to the moving launch. Its mesh census rises from 8,176 triangles across two meshes to 65,812 across seven. This is one model instance. Reflections and shadow passes can submit its triangles again. [Geometry census](media/launch-skipper/census.json)

At the forward helm camera the sampled production frame rose from 103 to 126 draw calls and from 593,006 to 818,582 submitted triangles across 21 passes. During the six-second recording the candidate swept through 76.81 degrees. Browser callback intervals measured 18.1 ms median and 18.3 ms p95. The earlier e1 recording measured 16.7 and 16.8 ms under a different observed browser cadence. These short recordings cannot isolate GPU cost or establish sustained frame pacing. The candidate movie contains 275 encoded frames at 1920 × 1080 over 5.963 seconds.

The workwear, neck, hands and distinct facial planes read in the moving and fixed quarter views. At the nearest camera the outer armhole still has a strongly shaded edge, and the canvas cap and the cushion behind the operator remain visually smooth. At the original aerial scale, the face occupies only a few pixels. These captures establish a local operator improvement. The wider coastal review remains open.

## Reproduction

Install the private City fleet locally using the repository setup. Serve the baseline and candidate production builds on separate loopback URLs. Set the variables below to their real addresses, 64-digit JS hashes and capture directories. The e1 ordinary directory contains the published stern-quarter frame, V4 registration and stern-turn recording from the integrated coastal review.

```powershell
$env:BIOTA_ADDITIONAL_POSES = 'bench/transport/skipper-poses.json'
node bench/transport/holdout-capture.mjs $baselineUrl $baselineClose $baselineHash operator-quarter operator-helm operator-quarter-overcast
node bench/transport/holdout-capture.mjs $candidateUrl $newViews $candidateHash still-V4-noon stern-quarter operator-quarter operator-helm operator-quarter-overcast stern-turn
python bench/transport/score-skipper.py $e1Ordinary $baselineClose $newViews $out
node --import tsx bench/transport/score-skipper-contact.mjs $digitLabels $contactOutput
python scripts/build-skipper-skin.py
npm test
npm run build
```

The digit labels come from the source output of the driver's MakeHuman rebuild. The original hardware frames remain in the capture directories. The side-by-side sheets use identical crop coordinates on both halves. [Driver asset rebuild](../scripts/build-driver-grip.py)
