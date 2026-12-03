# Asset and dependency provenance

## External runtime materials

Poly Haven's asset license explicitly permits use and redistribution under CC0: https://polyhaven.com/license . The Poly Haven asset channels were downloaded from provider-returned URLs and verified against provider MD5 values. The ambientCG importer verifies the SHA-256 of its source archive before extracting the original JPEGs. Their committed SHA-256 values, byte sizes, exact URLs and color spaces are in `assets/materials.json`.

| Material | Creator | License | Physical scale | Source |
| --- | --- | --- | --- | --- |
| Aerial Grass Rock | Rob Tuytel | CC0-1.0 | 15m per tile | https://polyhaven.com/a/aerial_grass_rock |
| Sandy Gravel02 | Dario Barresi | CC0-1.0 | 2.5m per tile | https://polyhaven.com/a/sandy_gravel_02 |
| Asphalt02 | Rob Tuytel | CC0-1.0 | 3m per tile | https://polyhaven.com/a/asphalt_02 |
| Brushed Concrete | Dimitrios Savva (photography), Dario Barresi (processing) | CC0-1.0 | 2.5 m per tile | https://polyhaven.com/a/brushed_concrete |
| Aerial Asphalt 01 | Rob Tuytel | CC0-1.0 | 30 m per tile | https://polyhaven.com/a/aerial_asphalt_01 |
| Grass 004 | ambientCG | CC0-1.0 | 1.4 m per tile | https://ambientcg.com/view?id=Grass004 |
| Dry Mud Field 001 | Rob Tuytel (photography), Rico Cilliers (processing) | CC0-1.0 | 3 m per tile | https://polyhaven.com/a/dry_mud_field_001 |
| Wood Planks Grey | Rob Tuytel | CC0-1.0 | 1.5 m across five planks | https://polyhaven.com/a/wood_planks_grey |
| Leafy Grass | Charlotte Baglioni | CC0-1.0 | 2m per tile | https://polyhaven.com/a/leafy_grass |
| Sparse Grass | Amal Kumar | CC0-1.0 | 2m per tile | https://polyhaven.com/a/sparse_grass |
| Gravel Floor 02 | Dimitrios Savva (photography), Jenelle van Heerden (processing) | CC0-1.0 | 2 m per tile | https://polyhaven.com/a/gravel_floor_02 |
| Brown Mud Leaves 01 | Rob Tuytel | CC0-1.0 | 1.30 m per tile | https://polyhaven.com/a/brown_mud_leaves_01 |
| Forest Leaves 02 | Rob Tuytel | CC0-1.0 | 3.001 m per tile | https://polyhaven.com/a/forest_leaves_02 |
| Dry Decay Leaves | Amal Kumar | CC0-1.0 | 2 m per tile | https://polyhaven.com/a/dry_decay_leaves |

The beach, seafloor and gravel shoulder share a derivative of Dario Barresi’s Sandy Gravel 02 albedo. A broad brightness and colour gradient in the source scan repeated across the coast every 2.5 m. `scripts/balance_sand.py` measures that gradient in linear light, filters it across the wrapped tile boundary and divides it out per channel. The manifest records the source and derivative hashes. The normal and roughness maps retain their original texel alignment.

Each scan includes diffuse, OpenGL normal and roughness JPEG channels. Aerial Asphalt 01 uses 2K maps across the workshop yard. The other scans use 1K maps. Diffuse is sRGB; normal and roughness are linear data. The terrain blends the procedural Grass 004 turf, scanned Dry Mud Field 001 and scanned Sandy Gravel 02 using registered albedo, tangent normals and roughness for each. Earlier grass scans remain in the pinned source set. The renderer packs normal XY and roughness into a linear response texture for each ground material. Asphalt also carries the source photo lightness in alpha. The turf carries its source normal Z in alpha so filtered blade-normal variance increases the effective roughness at a distance. The broad 30 m asphalt response is box-filtered to 512 px alongside the full-resolution 2K albedo and a separate close aggregate scan. The generator and output hashes are in `scripts/pack_ground_response.py` and `assets/surface-response.json`. Provider preview renders, logos and website text are not used as scene assets.

## Detailed hero vehicle

Car Concept, converted and optimized by **Eric Chadwick**, **©2024 Darmstadt Graphics Group GmbH**, uses **CC BY 4.0**. The original concept model was CC0 by UnityFan. Upstream source is pinned to commit `e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea` in [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept).

The derived asset omits `Khronos_C.jpg`, `Tireside_C.png` and `Tireside_N.jpg`, removes every reference to those trademark-bearing maps, and retains the author/license notices. Original plate and sidewall detail replace the omitted marks. BIOTA normalizes the coupe to 4.8 m, rigs its wheels and steering, adjusts material response and fits the driver and camera rigs. It does not claim endorsement by the asset authors or Khronos Group.

The complete modification record, full license text, exact upstream evidence hashes and retained-file checksums live in `public/assets/vehicles/carconcept/`. `scripts/import-carconcept.py` reproduces the derived subset. The app exposes the attribution through its Asset credits link.

The owner identified Epic’s [City Sample Vehicles](https://www.fab.com/listings/2909157b-ddfa-4cef-a925-69dc2467021f). The owner's Fab library shows Standard License for this listing. The [Fab Standard License](https://www.fab.com/eula) permits incorporation into a project using compatible tools. The source pack is distributed in Unreal Engine format. Keep the original download and standalone exports outside the public repository. In the local build, five Epic vehicle Blueprints supply six moving vehicles and four parked vehicles. The windshield and cabin views use the separate CarConcept hero coupe. The exported assemblies include the original body, glass, wheels, PBR texture tiles and source material assignments. The adaptation packs the tiled textures for WebGPU, converts wheel axes and adds local paint finishes and registrations. The step van retains Epic’s separate left- and right-side delivery graphics on a cream finish.

Two additional owner-library models are incorporated in the local roadside laboratory. Switchboard Studios' Vehicle Variety Pack supplied the single-cab pickup and Volume 2 supplied the blue sedan. Both listings showed the Fab Standard License in the owner's library. The lab uses the actual skeletal assets, four original wheel pivots, four material slots per vehicle and 2K derivatives of their authored 4K maps. The converted files stay in local private storage. The [Switchboard import guide](../bench/transport/SWITCHBOARD.md) describes the required source assets, conversion and lab installation. [Vehicle Variety Pack](https://www.fab.com/listings/dc1ada50-2523-44b1-b0e2-a72d14076fb4) · [Vehicle Variety Pack Volume 2](https://www.fab.com/listings/591e3b3f-9d49-4cd2-8e28-d471c1a10cab)

For the City Sample pickup, the near-camera paint and chrome come from Epic's original high-resolution vehicle body. After the fleet import, use `python scripts/import-city-close.py --help` for the Unreal source, licensed decoder and local atlas inputs that reproduce the audited high-detail shell. The importer invokes `scripts/pack-city-close.py` to write the two recovered sections under the ignored local fleet directory. The audit records the UE asset, recovered corner normals and source checksums. [Panel comparison and measured geometry change](ROADSIDE_STUDY.md)

The conversion job in `scripts/import-city-vehicles-job.json` identifies the source assets. With the original `Content/CitySampleVehicles` installed in an Unreal project, the local artwork can be regenerated with:

```sh
python scripts/import-city-vehicles.py --editor <UnrealEditor-Cmd.exe> --project <project.uproject> --job scripts/import-city-vehicles-job.json --work bench/results/city-geometry-check --output public/assets/vehicles/city-sample
npm run build
```

The private derived assets have individual SHA-256 hashes in the local fleet manifest. A checkout without this private data renders the project-original traffic.

## Detailed coastal trees

The street canopy uses four derived sprays composed from Island Tree 02 leaf photographs by Rob Tuytel and Rico Cilliers. The original scan and the four-spray derivative are registered in the [foliage source record](../public/assets/vegetation/station-oak/source.json).

The station tree has an original continuous scaffold and uses Charlotte Baglioni’s CC0 Jolcham Oak Bark 01 scan. BIOTA uses its 1024 × 2048 base color, tangent-space OpenGL normal and roughness maps. The photographed area covers 1 × 2 metres. The register includes the original download URLs and SHA-256 digests. [Poly Haven source](https://polyhaven.com/a/jolcham_oak_bark_01) · [Material register](../assets/materials.json)


[Island Tree 02](https://polyhaven.com/a/island_tree_02) comes from Poly Haven under **CC0-1.0**. **Rob Tuytel** performed scanning and processing; **Rico Cilliers** performed cleanup and processing. Four placed instances share the derived mesh and maps. BIOTA reduces the authored source to 95,000 triangles, roots and orients it in metres, packs leaf opacity, preserves the branch texture transform, and adds its own wind and thin-leaf lighting.

`public/assets/vegetation/island_tree_02/` contains the CC0 text, attribution, exact source and retained-file checksums, geometry audit and derived runtime files. `scripts/import-island-tree.py` and `scripts/export-island-tree.py` reproduce the derivation. The original full-resolution Blender source is not redistributed in the runtime folder. The derived asset's name includes `lod2`, but this does not imply runtime LOD selection or validated projected error.

## Driver scan and sky photographs

Infinite, 3D Head Scan by Lee Perry-Smith is licensed under CC BY 3.0. The runtime crops the bust at the collar, fits the head in metres and supplies original clothing, eyewear and gaze motion. The GLB and map bytes are pinned to three.js commit `f265b19cceb299184bcc26653ad53452c4349e70`. [Source files](https://github.com/mrdoob/three.js/tree/f265b19cceb299184bcc26653ad53452c4349e70/examples/models/gltf/LeePerrySmith) · [Creator notice](../public/assets/driver/LeePerrySmith_License.txt) · [File hashes](../public/assets/driver/asset-manifest.json) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

The six Poly Haven CC0 sky photographs supply the background and environment lighting. The importer verifies the provider's MD5, crops the upper hemisphere, encodes bounded linear radiance into a PNG and measures the direction of its brightest pixel. Each weather record names the photograph and includes the source URL, derivative SHA-256 and solar or lunar orientation. [Source register](../assets/skies.json) · [Importer](../scripts/import-skies.mjs) · [Provider license](https://polyhaven.com/license).

## Photographic verge grass

Rico Cilliers created Grass Medium 02 for Poly Haven under CC0. BIOTA simplifies five original tufts, preserves the photographed blade maps, and packs source opacity into the albedo. Instancing, placement and wind are authored in BIOTA. [Asset](https://polyhaven.com/a/grass_medium_02) · [Source and distributed hashes](../public/assets/vegetation/grass_medium_02/asset-manifest.json) · [Rebuild script](../scripts/import-verge-grass.py).

## Original project assets

Apart from the licensed models and photographic materials above, `src/world`, `src/vegetation` and `src/water` contain the original procedural models, placements and maps. Stable source asset records are exported by every scene system. Their geometry does not derive from Rockstar game files. The driver uses a scanned head with original clothing, arms and seated pose.

## Software

| Dependency | Pinned version | License/source |
| --- | --- | --- |
| Three.js |0.181.2|MIT; https://github.com/mrdoob/three.js/blob/r181/LICENSE |
| three-mesh-bvh |0.9.2|MIT, triangle hierarchy construction. [Distributed license](../public/licenses/three-mesh-bvh.txt) |
| Vite |7.2.2|MIT; package license |
| TypeScript |5.9.3|Apache-2.0; package license |
| Playwright |1.56.1|Apache-2.0; user-local validation only |
| webgpu / Dawn Node |0.6.2|Package and bundled Dawn licenses; https://github.com/dawn-gpu/node-webgpu |
| @napi-rs/canvas |1.2.1|MIT; software diagnostic image decode/encode |

Full package licenses remain in their packages. No third-party asset license is replaced by this register. Original project code has not been assigned an additional open-source license by this implementation pass; the repository owner can choose its distribution license.

The UI currently requests DM Sans and Manrope from Google Fonts, with system font fallbacks. These font families use the SIL Open Font License; they are UI text only, not render assets.

## Evaluation references

The original specification PDF embedded seven 1920 × 1080 frames. The owner supplied ten 3840 × 2160 screenshots for the Windows comparison. They are stored locally under the ignored `bench/results/reference-originals/` directory.


## Shoreline field recording

“Oceanwavescrushing” by Luftrum was recorded at Kalundborg Fjord. The [distributed Ogg source](https://commons.wikimedia.org/wiki/File:Oceanwavescrushing.ogg) is licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Source SHA-256 is `2a56648817264b6caa30426baa2245a03041b1febe9faa7b9235d7cc539aa9ca`. The runtime excerpt selects seconds 9 through 113, crossfades its final four seconds into seconds 5 through 9 for a continuous loop and encodes stereo AAC at 112 kb/s. The distributed file at `public/assets/audio/kalundborg-surf.m4a` has SHA-256 `408665ea1dca12444926fba0d6c0442999d1d812851c711bbec3b2dec560454c`. The app loads it when sound is enabled.

## Sea-grape foliage

Forest and Kim Starr photographed this *Coccoloba uvifera* leaf at Lido Beach. BIOTA traces its outline, removes the background, resamples the image and registers the petiole on an original folded leaf mesh. The source and derivative use CC BY 3.0. [Original photograph](https://commons.wikimedia.org/wiki/File:Starr_031108-0019_Coccoloba_uvifera.jpg) · [License](https://creativecommons.org/licenses/by/3.0/) · [Source and derivative hashes](../assets/sea-grape.json)

## Propeller wake coverage

Rijkswaterstaat, Data-ICT-Dienst, Beeldarchief Rijkswaterstaat supplied the photograph *Propeller-wake*. The photographer is uncredited. BIOTA crops the water surface, estimates bubble coverage from linearized luminance, blends the edges into a repeating scalar field and resamples to 512 × 256. The original and derivative are licensed CC BY 3.0 NL. The generator verifies the source JPEG. [Source photograph](https://commons.wikimedia.org/wiki/File:Propeller-wake.jpg) · [License](https://creativecommons.org/licenses/by/3.0/nl/) · [Rebuild script](../scripts/build-wake-coverage.py)

## Driver arms and hands

MakeHuman Community supplies the CC0 base mesh, rig weights and middle-aged male diffuse skin. BIOTA extracts the arm and hand topology, fits it around the pickup wheel and the smaller launch helm, and crops the original skin to the UVs used on the arm. The skipper shares the attributed Lee Perry-Smith head above. Its lossless scalp texture adds a short haircut in the scan’s UV coordinates and retains the decoded face colour outside that mask. [Scalp texture recipe](../scripts/build-skipper-skin.py) BIOTA authored the skipper’s clothes, flotation vest, work shoes and canvas cap. The rebuild script pins the mesh revision and verifies the downloaded skin, rig and geometry hashes. [Core asset license](https://static.makehumancommunity.org/about/license.html) · [System skin pack](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) · [Rebuild script](../scripts/build-driver-grip.py)

## Soil and litter on the coastal bank

The bank retains the two scans’ registered pigment, OpenGL normals, roughness and displacement. Height is encoded in the upper half of the packed response alpha channel. The ground shader uses it at soil, stubble and loose litter boundaries. [Source files, authors and fingerprints](../assets/materials.json) · [Channel packer](../scripts/pack_ground_response.py)


## Shoreline stone scans

The shoreline uses three Poly Haven models under CC0. Jenelle van Heerden made [Rock 07](https://polyhaven.com/a/rock_07) and [Rock 09](https://polyhaven.com/a/rock_09). Rob Tuytel made the weathered limestone ledge [Coast Rocks 05](https://polyhaven.com/a/coast_rocks_05). BIOTA reduces their mesh data and keeps the photographed diffuse, OpenGL normal and roughness channels at 1K. The source record pins the original 1K glTF, binary and material files. [Provider URLs, MD5, byte counts and SHA-256](../assets/tidal-stone-sources.json) · [Poly Haven license](https://polyhaven.com/license)
