# Frozen street reference memory

The cabin’s full-street Cycles reference retains the original posed geometry, materials, glazing and lighting. Two guarded attempts exhausted the available Windows commit margin during import. The analytic fixtures passed on HIP. The two interrupted imports produced no full-world illumination result. [Device and memory measurements](CABIN_BOUNCE_CONTROLS.md#measured-backend-preflight)

## What the scene stores

The block census reads the Blender 5.2 file and visits each mesh datablock once. This counts authored mesh data shared by objects, so its polygon total can differ from a count that expands every drawn instance. Image counts follow external paths actually stored in the frozen world. Channel bytes give raw file-channel footprints before decoding into Blender’s internal formats, mipmapping or device upload.

The 1,432,511,887-byte file contains 753 mesh datablocks, 16,423,635 vertex slots and 12,183,217 faces. Mesh attributes and face offsets occupy 1,333.20 MiB. Among the largest arrays are edge endpoints (196.39 MiB), UVs (192.40 MiB), positions (187.95 MiB), color (170.19 MiB) and custom normals (139.43 MiB). The external images account for another 588.83 MiB across 122 PNGs and 183.52 MiB across 166 EXRs, measured as file channels. [Full layer counts and fingerprints](media/cabin-street/reference-footprint.json)

```powershell
python bench/transport/cabin-aperture/blend-footprint.py $frozenStreetBlend footprint.json --replay
```

The optional replay compares the complete original byte stream with one that substitutes a previous on-disk copy of each identical same-named mesh layer. It preserves source headers, array addresses, ordering, padding and all surrounding bytes. The source fingerprint is pinned in the script. The process reads the file through a memory map and never opens the world in Blender.

The replay substituted **3,418** array payloads totalling **574.24 MiB** and reproduced the full frozen source SHA-256. The remaining canonical byte ranges total 830,380,041 bytes before any chunk index. Repeated data was concentrated in edge indices, color and UV layers. Only 734,940 position bytes could be shared this way, so replacing differently posed trees with a single geometry would require additional proof. [Replay results](media/cabin-street/reference-footprint.json)

## Lower-memory alternatives

The first operational option is to free enough system commit to open this exact file in the original renderer. Windows can report substantial available physical RAM while the machine approaches its commit limit. Resource eligibility uses the smaller margin and retains a guard during import and rendering. [Guarded import data](media/cabin-street/reference-backend-check.json.gz)

The byte replay identifies an opportunity for a reader that shares identical read-only arrays. Ordinary Blender resolves each stored mesh at load time. A smaller archive alone therefore cannot demonstrate lower peak render memory. Peak memory also includes decoded images, dependency-graph evaluation, render-side geometry and acceleration structures. The recorded process samples do not isolate allocations for those stages.

A second option would spatially chunk the original world for ray tracing. Each chunk must retain exact posed vertex positions, triangle identities, UVs, split normals and material assignments. At every ray segment, a renderer would compare intersections from **all** eligible chunks before shading the nearest hit. A deterministic source-ID tie-break resolves coincident hits. The renderer must continue cutout and optical transmission along the same path and repeat that search for subsequent bounces. Independently shading each chunk would lose occlusion and light exchange across boundaries. This would be a new backend requiring registered direct, bounce and transparent-material equivalence checks before using it to attribute cabin lighting errors.
