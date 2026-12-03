# Immutable texture uploads on V3

The V3 first beauty copied the same 2048 × 2048 CarConcept ambient-occlusion image into **19 separate textures**. That one image accounts for 304 MiB of the 461.15 MiB logical external uploads and 209 of the 797 mipmap passes. Each texture received one base-level upload and 11 mipmap render passes.

| Source verified from trace labels and installed assets | External uploads | Logical MiB | Mip render passes |
|---|---:|---:|---:|
| CarConcept Occlusion.jpg | 19 | 304.00 | 209 |
| Unnamed targets, grouped by dimensions in the JSON | 39 | 101.49 | 376 |
| Named island tree and grass PBR textures | 9 | 36.00 | 90 |
| City vehicle emissive atlas, 2040 × 2040 | 1 | 15.88 | 10 |
| Other named CarConcept JPEG and PNG maps | 13 | 3.54 | 94 |
| BIOTA registration plate and sidewall normal | 1 | 0.25 | 18 |

The anonymous set includes seventeen 1024² uploads totaling 68 MiB, two 1024 × 2048 uploads totaling 16 MiB, and smaller images. The six mips on an unnamed 64² target and nine on the sidewall normal used data paths outside the external upload API. Trace labels and dimensions alone cannot identify individual anonymous source URLs. The City emissive label and size occur in multiple local family GLBs. The native trace does not identify which family supplied that particular binding. [All labeled and anonymous texture groups with upload counts, bytes, call time and mip counts](textures.json)

## How a 456 kB JPEG became 304 MiB of uploads

The source CarConcept glTF defines one AO texture at index 2, one sampler, and 19 material references. All 19 use UV channel 1 with no separate texture transform. Seventeen materials use AO strength 0.85 and two use zero. The JPEG is 456,075 bytes with SHA-256 `ddc9708f8a84ee900f4b39eec3200b5fda4fd9c4b5dda315d97c7f52e8045f9e`. Its decoded GPU base extent is 16,777,216 bytes per destination. The warm HTTP transfer for the whole navigation was only 16,461 bytes.

BIOTA loads this asset with GLTFLoader in `src/world/vehicle-asset.ts`. The pinned Three.js `examples/jsm/loaders/GLTFLoader.js` function `assignTexture` clones the original texture on each nonzero texCoord assignment and then selects the UV channel. Cloning shares the Three.js source image. The WebGPU texture cache in `src/renderers/common/Textures.js#updateTexture` is keyed by the individual Three.js texture object. It therefore allocates and uploads every clone, then calls the GPU mipmap generator. The underlying browser methods are in `src/renderers/webgpu/utils/WebGPUTextureUtils.js#_copyImageToTexture` and `WebGPUTexturePassUtils.js#generateMipmaps`. The latter creates a mipmap encoder and renders into each lower mip level. The retrieved trace matches this exact sequence 19 times.

## Controls in priority order

1. **Share the immutable imported UV1 AO texture.** Private candidate `c404f3f6a1aff8b5b08f2261014c89b9c6cc7b92` replaces equivalent AO slots before the coupe is normalized. Matching includes the same Three image source, UV channel, transform and matrix, sampling state, format and color space. It keeps individual AO strength on each original material. An alias referenced by another material slot stays live. The native existing mip generator still prepares one full AO pyramid on the first validated draw. The predicted exact difference is 18 fewer base uploads (288 MiB), 198 fewer mip passes and 384 MiB less logical texture allocation including mips, minus 24 bytes from integer mip dimensions. A new trace can falsify all three counts. The measured warm readiness difference was 15 ms in one pair. [Measured comparison](../../../STARTUP_BEAUTY.md)
2. **Pre-upload the canonical map with the existing generator.** A separate private control could initialize just that shared texture after decode with Three.js `renderer.initTexture`, allowing other scene construction to overlap its upload. Retain all existing readiness validation and verify zero repeated AO uploads at ordinary first use. A shorter beauty accompanied by an equally longer preparation does not improve total startup.
3. **Pre-generated mips for unique immutable assets.** Defer until the first control shows how much time remains. Use exact decoded color, alpha, address mode and equivalent filtering at every mip level with lossless storage, and validate byte differences. Uploading 12 authored levels instead of generating 11 mip renders can increase transfer and JS work. Choosing this ahead of sharing would still allocate every duplicate.

The signed native baseline has 111 command submissions. Nineteen were AO mip chains, so a change that only removes these duplicate chains predicts 93 submissions, 64 external uploads and 599 mipmap passes if everything else remains equal. The anonymous uploads and shadow pipeline counts remain separate sources of uncertainty. The two clean compiled distributions share all 193 non-entry files byte-for-byte, including all countable scene and fleet assets. Only the index HTML and its JS bundle differ.

Both real glTF imports were also run through the normal scene normalization in Node with the same CPU JPEG decoder. The 49 meshes and 213,347 triangles matched, including an exact SHA-256 of each named mesh's position, normal, UV0 and UV1 arrays. All 19 named material records matched individually on decoded level-zero pixel hash, strength, UV channel, transform, color space and filter/wrap/anisotropy state. The original had 19 texture objects sharing one source image. The candidate had one texture object with the same image. These are CPU asset-equivalence checks. [Baseline](carconcept-baseline.json) · [Candidate](carconcept-candidate.json)
