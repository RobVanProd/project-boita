# Station oak scaffold

The oak beside the sidewalk now has continuous wood across its trunk and large forks. A single surface runs from the flared base into five scaffold limbs and the continuing leader. Where a limb divides, both outgoing branches share a bark ridge. A subdivision step rounds the collar. Each subleader tapers into smaller laterals that support groups of leafy shoots.

![The same front-lit fork with neutral and authored bark, before and after](media/oak-scaffold/fork-comparison.jpg)

## The tree on the street

The street comparison holds the camera, traffic time, sky and exposure fixed. The left image shows the preceding street geometry in the production-detail benchmark control. The center and right use the same revised wood and ground. Only the center restores the former large painted leaf cards. The elevated camera shows the foliage against the sky, road and the vehicles below. The standing camera shows how it reads from the sidewalk. [Noon street](media/oak-scaffold/street-noon.jpg) · [Overcast street](media/oak-scaffold/street-overcast.jpg) · [Exact cameras and detail counts](media/oak-scaffold/street-cameras.json)

![Old street, new scaffold with former painted cards, and current photographed sprigs from the identical street cameras](media/oak-scaffold/street-noon.jpg)

## Shape and material controls

Each link contains the same close, middle and whole-crown camera, with the previous tree on the left. The native frames were captured at 1920 × 1080. Both versions use the original lens, eye positions, sun direction, weather, exposure, wind and scene time. The view matrix and projection match exactly across all 18 pairs. The neutral material has a scene-linear diffuse value of 0.18 and unit roughness. This exposes changes in taper, fork geometry and crown grouping independently of the bark scan.

| Light | Photographed bark | Neutral wood |
| --- | --- | --- |
| Front-lit noon | [Front-lit oak](media/oak-scaffold/front-authored.jpg) | [Neutral front-lit oak](media/oak-scaffold/front-neutral.jpg) |
| Backlit noon | [Backlit oak](media/oak-scaffold/back-authored.jpg) | [Neutral backlit oak](media/oak-scaffold/back-neutral.jpg) |
| Overcast | [Overcast oak](media/oak-scaffold/overcast-authored.jpg) | [Neutral overcast oak](media/oak-scaffold/overcast-neutral.jpg) |

The station scaffold has 8,912 triangles. After welding the texture seams for inspection every scaffold edge has exactly two oppositely wound uses, all vertices belong to one connected component, and every face agrees with its averaged surface normal. Tests check the 670 textured stem attachments. The street specimen now uses 31,112 wood triangles, down from 32,748. The optional photographed tree retains its original 281,400 blades. The ordinary street represents leaves with two curved sheets per terminal. The 1,340 shoots add up to 10,720 leaf triangles. Each chooses from four photographed sprays. An authored spray contains 198 individually placed blades sampled from the already-licensed Island Tree 02 scan. The two sheets diverge around each woody stem. Mapping the 265,320 nominal petiole-to-tip segments through their actual planted triangles gives a median blade length of **8.9 cm**. The middle 90% span 5.6–13.7 cm. These are authored sizes before occlusion and filtering. [Physical leaf-size distribution](media/oak-scaffold/leaf-scale.json) The old individual blade marks spanned 70–98 pixels per 512-pixel card; the new photographed blades span 21–39 pixels before foreshortening. The optional 562,800-triangle photographed canopy uses its original individual blades. Both versions grow from the same woody ends. [Foliage source and hashes](../public/assets/vegetation/station-oak/source.json) [Geometry checks](../tests/roadside-oak.test.ts) · [Native capture manifests](media/oak-scaffold/capture.json)

The former 256-pixel painted map supplied color alone. Charlotte Baglioni’s photographed oak bark contributes base color, an OpenGL tangent-space normal map and roughness. The original 1024 × 2048 source maps cover 1 × 2 metres. On the trunk the bark repeats three times around the circumference, with a vertical repeat every two local metres along the wood. Each limb takes a whole number of circumferential repeats. This maintains a continuous texture seam around a section while its projected scale changes with the taper. The normal and roughness textures use linear data sampling. The model does not physically displace its outline from this scan. [CC0 scan and source photographs](https://polyhaven.com/a/jolcham_oak_bark_01) · [Source hashes and channel roles](../assets/materials.json)

## What the images still show

The new fork blends through the trunk in the neutral close-up. In the complete crown, the added subleaders break up the open band between the low and high sprays. Individual tip groups still form rounded clumps against the sky. In the street, the nearest shaded sprays can lose internal separation and their cutout edges still depend on sampling as they recede. The auxiliary tree with individual photographed blades exposes small angular twigs at close range. These 18 stationary camera pairs establish shape and material changes. They do not measure moving-edge shimmer or solve indirect illumination.

## Inspect and reproduce

The interactive inspector provides the three fixed distances, three lighting arrangements, neutral and authored bark, visibility and lighting buffers. [Open the revised oak on the capture workstation](http://127.0.0.1:5185/oak-scaffold/inspect.html?oakLight=front&oakView=mid) · [Open the original specimen on the same workstation](http://127.0.0.1:5185/oak-study/inspect.html?oakLight=front&oakView=mid)

Build the production app in a clean checkout first, then generate the inspector. Serve it from the same root as the production assets. The optional previous-specimen capture must use a build of the preceding geometry and shaders. Save that output before capturing the replacement. Each capture verifies the hardware backend, output resolution and browser errors.

```powershell
npm ci
npm run build
node bench/transport/oak-study-build.mjs . dist/oak-scaffold /oak-scaffold/
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

```powershell
$work = 'bench/results/oak-scaffold'
node bench/transport/oak-scaffold-capture.mjs http://127.0.0.1:4174/oak-study/ "$work/before"
node bench/transport/oak-scaffold-capture.mjs http://127.0.0.1:4173/oak-scaffold/ "$work/current"
# Use verge-ground.mjs with --surroundings in the prior release to prepare the street cameras.
node bench/transport/verge-ground.mjs http://127.0.0.1:4174/ "$work/street-before" --surroundings
node bench/transport/oak-street-capture.mjs http://127.0.0.1:4173/oak-scaffold/ "$work/street-before" "$work/street-current"
python bench/transport/oak-scaffold-score.py "$work/before" "$work/current" "$work/review" --street-previous "$work/street-before" --street-current "$work/street-current"
```

The paired shape study keeps the existing street directional lighting field for both specimens. The isolated numerical lighting study uses its own matched surroundings. [Matched lighting field and Cycles study on the previous scaffold](OAK_MATCHED_LIGHT.md)
