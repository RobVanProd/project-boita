# Island Tree 02 — asset source and modifications

**Island Tree 02** by **Rob Tuytel** (scanning and processing) and **Rico Cilliers** (cleanup and processing), from **Poly Haven**. The asset is released under **CC0 1.0 Universal**.

- Primary asset page: https://polyhaven.com/a/island_tree_02
- Primary file API: https://api.polyhaven.com/files/island_tree_02
- Poly Haven asset licence: https://polyhaven.com/license
- CC0 legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode.en
- Full CC0 text: LICENSE-CC0-1.0.txt in this directory.

## BIOTA derivation

The public glTF contains only LOD0 (1,072,213 triangles). BIOTA instead takes the authored static LOD1 from the original Blender file and applies a deterministic Blender 4.3.2 collapse to 95,000 triangles. The source blend and downloaded source images are verified against the API's MD5 and an acquired SHA-256. Source geometry and UV/material assignments remain attributed to the original artists. The geometry-audit.json file records the source and output counts. The full-resolution mesh does not ship in BIOTA.

The isolated tree keeps its source metre scale. Runtime conversion roots the imported Y-up geometry without scaling the tree. Catalog dimensions included side-by-side LOD display objects and are not used for placement scale.

The original leaf diffuse RGB and scalar alpha are packed into one RGBA PNG. Alpha uses linear 16-bit-to-8-bit rounding; no gamma transfer is applied to alpha, and diffuse RGB is unchanged after source JPEG decode. The glTF explicitly uses MASK with cutoff 0.45, with double-sided leaves. Normal and packed ambient/roughness/metallic maps remain unmodified original files. The two original leaf inputs stay recorded in the source manifest but are not separately needed at runtime.

BIOTA's shared wind deformation and scene placement are runtime additions. Neither the artists nor Poly Haven endorse BIOTA.
