# Wet pickup reflection boundaries

The wet street showed a dark rectangle around the gold pickup's reflection. The shape followed the reflected capture's coarse lookup footprint. Disabling the traffic contribution removed the rectangle and the pickup reflection together. A matched control that tapered the original lookup's confidence softened the boundary in the offset camera but left a pronounced step at the station.

The production shader combines the original neighborhood with a wider position-and-coverage sample. Direct hits still dominate when their coverage is strong. At weakly supported pixels, the shader blends back to the environment instead of switching abruptly. The existing material roughness still sets the filtered reflection's width. The comparison uses two fixed 1280 × 720 hardware WebGPU cameras under the same wet sky at time 42.

![Before-and-after native frames of the same wet pavement and gold pickup from two fixed cameras](media/roadside/wet-pickup-reflections.jpg)

| Registered measure | Previous | Production |
| --- | ---: | ---: |
| Station edge step | 0.09201 | 0.01088 |
| Offset edge step | 0.04827 | 0.00700 |
| Mean station reflection contribution in the interior | 0.25783 | 0.25783 |
| Mean offset reflection contribution in the interior | 0.16209 | 0.16451 |

The two edge steps fell by 88.2% and 85.5%. The clean production variant reproduced the trial's values in the registered crop.

Measure the registered step using the median absolute luminance difference across adjacent columns in the visible rectangle boundary, after subtracting the image without traffic reflection. The mean contribution directly under the pickup is measured in the fixed interior patch. Both quantities use linear BT.709 luminance. The independent offset changes the position of the boundary across the screen. [Matrices, regions, and native image fingerprints](media/roadside/wet-pickup-reflections.json)

## Matched motion

A 60-frame native replay moves the pickup through 0.85 seconds of simulation while the camera translates 0.68 m sideways and 0.17 m along the street. Both variants use the same camera matrices and times for every frame. The hard boundary remains visible on the left as the truck approaches. It is softer on the right through the same movement. The two-second clip is encoded at 30 fps for inspection. The separate foreground tour records interactive performance. [Motion comparison](media/roadside/wet-pickup-motion.mp4) · [Every camera and time](media/roadside/wet-pickup-motion.json) · [Replay script](../bench/transport/road-reflection-motion.mjs)
## Reproduction

The four-control experiment uses source `3b4b17c` with the [study-only shader patch](../bench/transport/road-reflection-support.patch) applied. Serve it with a local Vite development server and the project fleet. The production comparison uses clean source `ed73a17` with the ordinary shader, served with Vite preview. The same capture script validates ordinary rendering with its `release` option.

```powershell
node bench/transport/road-reflection-support.mjs http://127.0.0.1:5203/ bench/results/road-reflection-support
node bench/transport/road-reflection-support.mjs http://127.0.0.1:5205/ bench/results/road-reflection-release release
python bench/transport/road-reflection-score.py bench/results/road-reflection-support bench/results/road-reflection-release docs/media/roadside
```

The fixed and moving views assess this reflection artifact. The integrated foreground tour measures delivery of the current build, with shader-isolated cost still unmeasured. [Native foreground tours](COASTAL_RELEASE_PACING.md#current-coastal-build-after-the-wet-reflection-correction)
