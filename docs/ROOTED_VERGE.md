# Ground cover along ten metres of sidewalk

This native 1920 × 1080 noon render shows the entire planted strip between the pavement and the oak. All four corners of its ten-metre footprint fall inside the frame. [Full-resolution street still, 397 KB](media/verge/whole-station-noon-1080.jpg)

The east verge now has a low layer of creeping grass between the existing pennywort, fallen leaves and exposed soil. The close comparison shows the blades crossing and arching over one another in sunlight and beneath the oak. At the pavement, individual blades reach over the worn edge while their roots stay on the bank.

![Noon and overcast views of the same grass and sidewalk, 60 cm above the pavement, before and after planting the runners](media/verge/rooted-verge-close.jpg)

From standing height the change is concentrated in the foreground. The same pickup, road markings, tree shadows and leaves on the sidewalk anchor both views. The broad, regularly shaped pennywort leaves and the sparse grass beyond the planted strip are still visible.

![Matched noon and overcast views along the sidewalk from 1.60 m, showing both the verge and its surroundings](media/verge/rooted-verge-standing.jpg)

## Wet ground under an overcast sky

The ordinary “After the rain” preset uses a partly cloudy sky. For this comparison both builds used the actual Kloofendal overcast sky and a surface wetness of 0.85. Inspecting the live shader inputs on the soil, travel-lane asphalt and sidewalk confirmed that all three received 0.85. The cropped detail shows where the newly planted blades cross the exposed damp soil at the pavement edge. The upper panels show the full planted length in the same light.

![Full station and nearby pavement edge under the same overcast sky and wet ground, before and after the verge revision](media/verge/wet-overcast-verge.jpg)

Exposure was 1.0, wind strength was 0.9, sun intensity was 0.45 and the sky radiance multiplier was 0.83. The sun direction, RGB irradiance and camera matrices matched exactly. The 1,701,024-byte diffuse irradiance volume also matched by hash. The wet baseline supplied the sky, local scenery and silhouette reflection textures to both captures. Reading those three textures back from the GPU verified that their bytes matched. The street enables its separate moving-vehicle road reflection pass only for its partly cloudy wet preset. That pass was inactive in both overcast frames. [Matched settings and texture hashes](media/verge/wet-overcast-settings.json) · [Reproducible capture](../bench/transport/verge-wet-overcast.mjs)

## Rooting and surface structure

The planted strip is 10 m long and 2.2 m wide. Each grass crown sends out two or three runners. They follow the triangles of the rendered bank and carry folded leaves at intervals of roughly 3–7 cm. The wind model fixes the stems to their rooting points and moves the leaf tips. The blades use three traced portions of Rico Cilliers’ photographed grass atlas, including the corresponding normal and roughness maps. [Poly Haven Grass Medium 02](https://polyhaven.com/a/grass_medium_02)

Distance from the walk and two authored scuffs determine where the soil shows through. Distance from the planted oak reduces the density near its crown. The terrain material uses those same metre-scale inputs to blend its existing grass and soil scans for color, roughness and normals. The tree still casts its moving shadows through the ordinary street lighting.

One square metre, beginning 25 cm from the sidewalk, contains **538 distinct rooting positions**. Multiple runners departing a shared crown account for 603 node placements there. A 256 × 256 top-down raster of the actual blades and stems covers **52.35%** of that square. Measured along ten consecutive square metres at the same distance from the sidewalk, coverage ranges from 37.97% to 55.47%. These percentages measure geometry before leaf opacity and lighting. Raycasts against the street terrain checked that sampled roots sit 0.8 mm above its triangles.

The full strip adds one instanced mesh with 1,801 runners, 26,231 blades and 229,266 triangles. It reuses the grass textures already loaded by the street. The model describes an authored growth pattern. Soil moisture, pedestrian traffic and botanical growth over time are outside this measurement.

## Capture and cost

Both builds ran the high profile on the same AMD RDNA 3 adapter through Chrome WebGPU. Each camera used the same world and projection matrices in both builds, with scene time fixed at 42 seconds. The standing lens used a 47° vertical field of view, and the close lens used 43°. Each 1280 × 720 image followed 64 settling frames. The comparison script checks both matrices, adapter identity, weather and dimensions before assembling the images.

| Sky and camera | Previous GPU passes | Revised GPU passes | Difference |
| --- | ---: | ---: | ---: |
| Noon, standing | 6.816 ms | 7.078 ms | +0.262 ms |
| Overcast, standing | 7.012 ms | 7.274 ms | +0.262 ms |
| Noon, close | 4.981 ms | 5.505 ms | +0.524 ms |
| Overcast, close | 5.243 ms | 5.636 ms | +0.393 ms |

Each value is the median sum of timestamped GPU pass durations over 90–95 stationary frames. CPU work, gaps between passes and presentation latency require separate measurements. The revised street also passed a fresh WebGPU startup at camera V7. The renders and timings compare the previous street bundle `41575b11` with the integrated bundle `abc1a84a`, which also includes the wet-terrain material revision. [Timing blocks, camera poses and full bundle hashes](media/verge/rooted-verge-timings.json)

The geometry census can be reproduced with `node --import tsx bench/transport/verge-metrics.ts`. To reproduce the imagery, start each street build on loopback, run the capture against each, then pass the two output directories to the comparison script. [Geometry census](../bench/transport/verge-metrics.ts) · [WebGPU capture](../bench/transport/verge-ground.mjs) · [Image comparison and timing summary](../bench/transport/verge-compare.py)
