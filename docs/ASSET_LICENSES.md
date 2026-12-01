# Asset and dependency provenance

## External runtime materials

Poly Haven's asset license explicitly permits use and redistribution under CC0: https://polyhaven.com/license . The asset channels below were downloaded from provider-returned URLs and verified against provider MD5 values. Their committed SHA-256 values, byte sizes, exact URLs and color spaces are in `assets/materials.json`.

| Material | Creator | License | Physical scale | Source |
| --- | --- | --- | --- | --- |
| Aerial Grass Rock | Rob Tuytel | CC0-1.0 | 15m per tile | https://polyhaven.com/a/aerial_grass_rock |
| Sandy Gravel02 | Dario Barresi | CC0-1.0 | 2.5m per tile | https://polyhaven.com/a/sandy_gravel_02 |
| Asphalt02 | Rob Tuytel | CC0-1.0 | 3m per tile | https://polyhaven.com/a/asphalt_02 |
| Leafy Grass | Charlotte Baglioni | CC0-1.0 | 2m per tile | https://polyhaven.com/a/leafy_grass |
| Sparse Grass | Amal Kumar | CC0-1.0 | 2m per tile | https://polyhaven.com/a/sparse_grass |

Each has diffuse, OpenGL normal and roughness JPEG channels at 1K. Diffuse is sRGB; normal and roughness are linear data. The current terrain blends the two grass diffuse/normal sets and shares Leafy Grass roughness to fit the baseline WebGPU texture budget. Aerial Grass Rock remains in the pinned source set but is no longer the active turf layer. Provider preview renders, logos and website text are not used as scene assets.

## Detailed hero vehicle

Car Concept, converted and optimized by **Eric Chadwick**, **©2024 Darmstadt Graphics Group GmbH**, uses **CC BY 4.0**. The original concept model was CC0 by UnityFan. Upstream source is pinned to commit `e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea` in [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept).

The derived asset omits `Khronos_C.jpg`, `Tireside_C.png` and `Tireside_N.jpg`, removes every reference to those trademark-bearing maps, and retains the author/license notices. Original plate and sidewall detail replace the omitted marks. BIOTA normalizes the coupe to 4.8 m, rigs its wheels and steering, adjusts material response and adds the original mannequin/camera. It does not claim endorsement by the asset authors or Khronos Group.

The complete modification record, full license text, exact upstream evidence hashes and retained-file checksums live in `public/assets/vehicles/carconcept/`. `scripts/import-carconcept.py` reproduces the derived subset. The app exposes the attribution through its Asset credits link.

## Detailed coastal trees

[Island Tree 02](https://polyhaven.com/a/island_tree_02) comes from Poly Haven under **CC0-1.0**. **Rob Tuytel** performed scanning and processing; **Rico Cilliers** performed cleanup and processing. Four placed instances share the derived mesh and maps. BIOTA reduces the authored source to 95,000 triangles, roots and orients it in metres, packs leaf opacity, preserves the branch texture transform, and adds its own wind and thin-leaf lighting.

`public/assets/vegetation/island_tree_02/` contains the CC0 text, attribution, exact source and retained-file checksums, geometry audit and derived runtime files. `scripts/import-island-tree.py` and `scripts/export-island-tree.py` reproduce the derivation. The original full-resolution Blender source is not redistributed in the runtime folder. The derived asset's name includes `lod2`, but this does not imply runtime LOD selection or validated projected error.

## Original project assets

Apart from the licensed hero and coastal tree assets above, `src/world`, `src/vegetation` and `src/water` contain the original procedural models, placements and maps. Stable source asset records are exported by every scene system. Their geometry does not derive from Rockstar game files. The mannequin is a simple original material/pose probe, not a photorealistic human.

## Software

| Dependency | Pinned version | License/source |
| --- | --- | --- |
| Three.js |0.181.2|MIT; https://github.com/mrdoob/three.js/blob/r181/LICENSE |
| Vite |7.2.2|MIT; package license |
| TypeScript |5.9.3|Apache-2.0; package license |
| Playwright |1.56.1|Apache-2.0; user-local validation only |
| webgpu / Dawn Node |0.6.2|Package and bundled Dawn licenses; https://github.com/dawn-gpu/node-webgpu |
| @napi-rs/canvas |1.2.1|MIT; software diagnostic image decode/encode |

Full package licenses remain in their packages. No third-party asset license is replaced by this register. Original project code has not been assigned an additional open-source license by this implementation pass; the repository owner can choose its distribution license.

The UI currently requests DM Sans and Manrope from Google Fonts, with system font fallbacks. These font families use the SIL Open Font License; they are UI text only, not render assets.

## Evaluation references

Seven user-supplied screenshot frames were recovered from `PROJECT_BIOTA_Engineering_Specification.pdf`. The PDF contains1920×1080 embedded copies, while the brief describes3840×2160 originals. Treat them as aesthetic reference frames, not native4K evaluation evidence. Their pixels are not part of the shipped runtime assets.
