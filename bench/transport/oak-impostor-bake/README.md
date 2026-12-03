# Two BIOTA woodland crown atlases

This CPU bake uses the original folded sprig geometry in production source `85b276fe7206faf083a0116d05a56d67ae120231`. Each of the two selected BIOTA trees needs a distinct foliage atlas. The existing wood draw supplies the trunk and branches, and the original mesh remains the comparison reference. Sprigs use the project’s adaptation of the CC0 Island Tree 02 photograph by Rob Tuytel and Rico Cilliers. [Source photograph and derivation](../../../public/assets/vegetation/station-oak/source.json)

| Current instance | Leaf form | Root, metres X/Y/Z | Leaf geometry |
| --- | --- | --- | ---: |
| oak-76 | 6324d3388aa1 | −183.889, 9.046, −196.496 | 5,360 triangles |
| oak-173 | 519773b4df46 | −121.357, 7.997, −181.772 | 5,360 triangles |

Each form has 144 orthographic views with yaw steps of 15° and elevations −18°, −6°, +2°, +10°, +22° and +42°. The bake records linear-filtered photographic albedo multiplied by the production vertex color, the double-sided interpolated normal and the frontmost alpha-tested depth. Each 128 × 128 view uses a 4 × 4 regular subpixel grid. RGB is the mean of covered samples in linear light. Alpha is the fraction covered at the ordinary 0.28 source cutoff. Depth and normal come from the covered subsample nearest the pixel centre, choosing the nearer hit on ties. The measured wood, wind, weather lighting and receiver material still belong to the application.

## Runtime contract

The manifest names all products and identifies the exact in-game transforms. It stores a common centre and metric extents per form. Matrices follow Three’s column-major convention. The image origin lies at the top-left. Use texture flipY=false. Regular sRGB sampling applies only to color RGB. Coverage alpha, packed depth and normal channels are linear. The raw streams contain top-to-bottom tightly packed RGBA unsigned bytes after gzip decompression. Use a data texture for geometry to preserve all bytes, particularly the fourth byte, which contains the low depth bits.

The tree-local direction N points from the crown centre **toward the observer**. Select the frame with maximum dot product with the normalized tree-local camera direction. U points right, V points up. As the first component of an azimuth increases from zero, N turns from +Z towards +X. Every frame record includes its basis and its integer tile row and column. For local tile coordinates `u,vTop` with both in [0,1], the centre of the top edge is at `center + halfExtent * V`.

```text
base       = center + (2*u - 1)*halfExtent*U + (1 - 2*vTop)*halfExtent*V
depthCode  = 256*Bbyte + Abyte
depth      = (2*depthCode/65535 - 1)*depthExtent
hit        = base + depth*N
atlasUV    = ((column + u)/columns, (row + vTop)/rows)
```

Use nearest sampling for packed geometry. Bilinear filtering of the high/low bytes will corrupt depth near integer boundaries. To bilinearly filter depth, decode all four valid texels before interpolation and guard discontinuities and empty samples. Require positive matching coverage before using geometry. The atlas has two clear guard pixels at the outside edge of each tile. Empty color pixels within four texels of live foliage borrow the nearest covered RGB while keeping zero alpha. All textures are supplied as a single level. Ordinary full-atlas mip generation would blend adjacent frame tiles at coarse levels.

The first two geometry bytes contain octahedrally encoded local normals with Z as the fold axis.

```glsl
vec2 p = geometryRG * 2.0 - 1.0;
vec3 n = vec3(p, 1.0 - abs(p.x) - abs(p.y));
if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
n = normalize(n);
```

The inverse transpose of the instance’s linear transform maps this normal into world space. The instance itself has non-uniform scaling. Derive the capture direction from the inverse instance transform of the world-space eye with the local centre subtracted, then normalize. The position exported for a texel lies on its central ray at the selected subsample’s depth. Near a silhouette it can differ laterally from that actual subsample by a fraction of a texel. The model stores one surface per sample. New surfaces revealed between capture angles, moving leaf tips, scene occlusion and the quality of a shader’s reconstruction all require checks in the moving street.

## Rebuild and independent control

Run these commands from the pinned checkout root, with its Node dependencies, Python NumPy/SciPy/Pillow and a C++17 compiler. On Windows the compiled binary receives an `.exe` suffix. The study needs only the project's tracked assets.

```powershell
$tools = 'bench/transport/oak-impostor-bake'
$bake = 'bench/results/oak-impostor-85b276f'
node --import tsx "$tools/export.mjs" "$bake/input"
g++ -std=c++17 -O3 "$tools/raster.cpp" -o "$bake/input/raster.exe"
python "$tools/bake.py" $bake
node "$tools/check-rays.mjs" $bake
```

The atlas directory contains its manifest and exact-byte PNG and raw gzip encodings. Both encodings were decoded and compared in full. Rebuilding the original geometry and raycasting 512 additional source subrays with Three and an independent BVH matched all 32 sampled coverage bytes. The maximum signed-depth difference was **0.147 mm**, and the maximum angular normal difference was **0.707°**. Witness pixels include partial silhouettes from both forms and both sides of the equator. `atlas/manifest.json` contains the exact pixel, signed depth and local hit for each witness. `ray-validation.json` records the independent comparison.

The four raw gzip streams together occupy 7,273,184 bytes on disk. Fully expanded on the GPU, four RGBA8 textures require exactly 36 MiB before allocator overhead or additional copies. Native frame times and visual results require a separate scene test.
