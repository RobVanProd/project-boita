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

### Preserving separately posed canopy meshes

The native copy experiment groups meshes only when dimensions, topology, complete material-slot identities, attribute schema and every non-writable attribute match. A compatible template supplies the shared layers. Each new mesh receives the original’s exact posed positions, packed split normals and remaining distinct layers. The 175 eligible children across 38 classes contain 758.01 MiB of counted arrays. Their distinct layers require 188.28 MiB, leaving **569.73 MiB of potentially shareable payload**. Blender describes copy-on-write sharing and the distinction between read-only and mutable access in its [developer documentation](https://developer.blender.org/docs/features/core/implicit_sharing/).

Six real source-pair tests cover every observed combination of differing layers. Blender 5.2.1 LTS copied the templates, restored the original child data and serialized each output separately. A second process inspected the native files and compared all 82 layer and face-offset payloads with the original hashes. All six preserved geometry dimensions, material slots and every byte of those payloads. The largest case included 64,320 posed vertices. This process took 2.5 seconds and peaked at 286.18 MiB private. Geometry validation applies to the tested meshes. Full-street peak memory and Cycles lighting still require independent measurements. [Per-case measurements](media/cabin-street/reference-mesh-sharing.json)

```powershell
python bench/transport/cabin-aperture/plan-shared-meshes.py $frozenStreetBlend $localRecipe
& $blender --background --factory-startup -t 1 --python-exit-code 1 --python bench/transport/cabin-aperture/check-shared-meshes.py -- $frozenStreetBlend $localRecipe $privateOutput
python bench/transport/cabin-aperture/verify-shared-meshes.py $localRecipe $privateOutput
```

Keep the generated recipe and native mesh files with the private source assets. Public evidence contains aggregate measurements and fingerprints. The opt-in `--mesh-share-plan` on the cabin reference runner checks scene object bindings, transforms, mesh dimensions, material slots and relevant mesh settings before a render. The ordinary reference path is the control.

The first real object-level check rejected a copy whose native render metadata differed. The source pair had different cached automatic generated-texture centers and extents. Matching triangle and attribute bytes alone had missed this. The revised installer restores the child's cached texture-space center, size and automatic/manual flag before repeating the check. The first retry was interrupted by the host guard after 1.8 seconds. Available system commit fell from 4.021 to 0.649 GiB while Blender itself held 0.22 GiB private. That interrupted attempt produced no binding or allocation result.

A later native run completed the corrected 12-object test in 2.5 seconds. After the six substitutions, each original object remained bound to the same named mesh and retained its posed transform, material slots and pass identity. Blender replaced the six corresponding mesh datablocks. All six matched the original texture-space center, size and selection. Twelve copies of the same 64,320-vertex oak mesh used **36.63 MiB less private memory** while their unchanged layers were shared. Forcing those layers into separate mutable storage increased private allocation from 334,614,528 to 373,026,816 bytes. That difference is 98.55% of the 38,977,932 bytes counted for the touched layers. The supervisor retained at least 8.21 GiB of available system commit and 15.44 GiB of physical RAM. [Native binding, allocation and host samples](media/cabin-street/reference-mesh-sharing.json)

The command below reproduces the 12-object comparison on Windows. The allocation result covers one oak shape in a sequential shared-then-materialized allocation control and excludes Cycles scene synchronization and tracing. The full-street test still needs to measure its own peak, then compare the intact CPU direct component with the original at both 1,024-sample seeds before emission subtraction.

```powershell
& $blender --background --factory-startup -t 1 --python-exit-code 1 --python bench/transport/cabin-aperture/check-shared-memory.py -- $frozenStreetBlend $localRecipe $privateMemoryOutput
```

### Reducing the initial native file load

The current `--mesh-share-plan` path first calls `bpy.ops.wm.open_mainfile` on the complete frozen file. It then applies the substitutions. Its six-case native result establishes a possible saving in retained mesh storage after open. It gives no reduction during that initial native load.

A file-backed experiment moves the substitution before initial load. The derived binary keeps each mesh ID and its material-slot table. Selected children open as empty meshes while the original templates and object records remain present. The full frozen index contains 909 objects, 753 meshes, 360 materials and 290 images. Deferring the 175 compatible children would remove 795,197,058 bytes of geometry and associated block framing from initial input. That yields a calculated file size of 637,314,829 bytes. Restoring the unique posed differences would read 197,427,600 bytes over the complete scene. These are file byte counts. [Frozen-world census and small native results](media/cabin-street/reference-deferred-import.json)

The native test exercised one real oak child. The small file shrank from 5,972,895 to 235,520 bytes, and the shell plus the saved source ranges recovered its full original fixture fingerprint. Blender opened this placeholder with zero vertices, edges, faces and corners. It reconstructed the original 64,320 vertices and 42,880 faces from the compatible template and 2,315,520 bytes of distinct positions, split normals and color, read directly from the frozen street. An independent pass over the saved native output matched the original sizes and SHA-256s of all **14 geometry layers and face offsets**, including all 5,735,205 bytes. The texture-space transform and selection also matched. A local test object remained bound to the hydrated mesh with the shell's material. The native run took 3.3 seconds and peaked at 292.91 MiB of sampled private memory. [Native receipt and proof scope](media/cabin-street/reference-deferred-import.json)

The first run rejected texture-space values from the earlier geometry-only specimen. Its saved automatic bounds described the template. Registering the tiny fixture to the original child's texture-space record fixed that mismatch. The test uses the real posed mesh and a synthetic object binding. The previous 12-object check covers released scene object bindings under substitution after loading the complete geometry.

```powershell
python bench/transport/cabin-aperture/deferred_mesh_blocks.py $frozenStreetBlend full-index.json --recipe $localRecipe
python bench/transport/cabin-aperture/deferred-fixture.py prepare $localRecipe $privateDeferredOutput --world $frozenStreetBlend --precursor "$privateOutput/1.blend"
& $blender --background --factory-startup -t 1 --python-exit-code 1 --python bench/transport/cabin-aperture/check-deferred-mesh.py -- "$privateDeferredOutput/registered-shell.blend" $frozenStreetBlend $localRecipe $privateDeferredOutput
python bench/transport/cabin-aperture/deferred-fixture.py verify $localRecipe $privateDeferredOutput
```

### Complete private file and reconstruction plan

The full writer produced a **637,314,829-byte** private scene file. Reading that file and substituting the original deferred ranges recovered the source's complete SHA-256. All 909 serialized object records matched byte-for-byte, including each object's owner data and material overrides. The native object, mesh, material and image identities matched the source. Each of the 175 deferred meshes retained its native ID, slot table and zero geometry counts. The writer uses 4 MiB file-transfer chunks and read-only memory maps. The generated binary, texture paths and per-asset reconstruction recipe remain private. [Full writer and independent audit receipt](media/cabin-street/reference-full-shell.json)

Of the 175 meshes, one receives data before serving as a template for another. The independent reader rejected a trial that placed its dependent mesh first. It also checked all 347 distinct posed layer ranges against their source hashes. They total **197,427,600 bytes**. The largest layer needs 1,665,168 bytes and the largest child needs 2,615,592 bytes of distinct input. These figures describe transfer size. Native scene evaluation, image decode and Cycles acceleration structures have their own memory costs. [Reconstruction measurements](media/cabin-street/reference-full-shell.json)

All 288 external images use absolute paths in the private file, which resolve to the same source files with the same hashes. The two generated lighting inputs retain their original IDs. The writer independently decompressed their archived floating-point pixels and verified the recorded sky and cloud hashes. The native reference must still restore those two inputs after opening the private file. The decoder checks the relevant native DNA offsets, including Blender's historical `SN` file code for `SR` screen IDs. A test that gave two data blocks in one mesh the same stored address was rejected. [Layout and lighting controls](media/cabin-street/reference-full-shell.json)

Comparison of every fixed field in each eligible native Mesh header exposed an additional distinction. **121 child/template pairs have different sculpt face-set display-color seeds.** The private file retains each original child value, and the reconstruction recipe records both values. The eligible meshes have no sculpt face-set attribute. A reconstruction that creates a Mesh datablock from a template must account for that field before claiming complete native metadata equivalence. Its effect on Cycles radiometry has not been measured here.

```powershell
python bench/transport/cabin-aperture/prepare-deferred-street.py $frozenStreetBlend $localRecipe $newPrivateFolder
python bench/transport/cabin-aperture/check-deferred-street.py $newPrivateFolder "$newPrivateFolder/independent-audit.json"
```

The remaining gate is a guarded native load and hydration of all 175 children, followed by comparison of the actual evaluated bindings, geometry and intact direct-light response at both registered seeds. Only that run can measure the full peak and establish lighting agreement.

A separate option would spatially chunk the original world for ray tracing. Each chunk must retain exact posed vertex positions, triangle identities, UVs, split normals and material assignments. At every ray segment, a renderer would compare intersections from **all** eligible chunks before shading the nearest hit. A deterministic source-ID tie-break resolves coincident hits. The renderer must continue cutout and optical transmission along the same path and repeat that search for subsequent bounces. Independently shading each chunk would lose occlusion and light exchange across boundaries. This would be a new backend requiring registered direct, bounce and transparent-material equivalence checks before using it to attribute cabin lighting errors.
