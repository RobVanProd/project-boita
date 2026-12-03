# Depth-aware oak atlas trial

This trial tests two ordinary woodland oaks seen at the registered V3 shoreline camera. Oak-76 and oak-173 use distinct 5,360-triangle leaf meshes. The detailed station oak is outside the trial. The test loads the current production scene and matches both instance matrices, source position and index hashes. The original leaf mesh and both atlas variants are rendered into isolated cutouts so their coverage can be measured without other trees, buildings or the shore in front. Wind is fixed at rest for both representations. The accepted driver pose remains part of the ordinary scene.

Both atlases store 144 directions, including views from below, at 128 × 128 texels per direction. Each texel stores photographed leaf color and coverage, a local normal, and a single nearest surface depth. A separate ray implementation agreed with all 32 covered-pixel samples across 512 source rays. Its maximum depth disagreement was 0.147 mm and its maximum normal disagreement was 0.707°. The four textures together occupy 7.27 MB compressed and 36 MiB of RGBA8 GPU storage. [Bake manifest](media/oak-depth-trial/manifest.json) · [Ray check](media/oak-depth-trial/ray-validation.json) · [Atlas samples](media/oak-depth-trial/atlas-contact.jpg)

The flat and depth-aware controls use the same nearest atlas direction. The first draws the frame's leaf coverage at its central plane. The second traces across the leaf bounds, samples packed depth from the atlas and writes the reconstructed depth into the native depth test. The captured leaf appearance uses a fixed test light and the ordinary V3 environment. The cutout coverage uses four subpixel samples per nominal 1080p pixel. Three blocker positions test what happens when opaque geometry intersects, precedes or follows the crown. [Earlier crown sizing study](SMARTIMPOSTER_OAK_STUDY.md)

## Native result

The RX 7800 XT rendered 132 capture images at the fixed test lens. The atlas with sampled depth preserved most of the crown shape and improved the blocker test. It changed the interior gaps faster than the real crown as the camera moved.

| Measure across both oaks | Flat atlas | Sampled depth |
| --- | ---: | ---: |
| Registered coverage overlap, oak-76 | 0.783 | 0.832 |
| Registered coverage overlap, oak-173 | 0.740 | 0.837 |
| Median coverage overlap across 34 orbit poses | 0.749 | 0.832 |
| Mean leaf-area bias over the orbit | −23.1% | −6.7% |
| Absolute blocker-visibility error summed across six controls | 12.25 pixels | 3.00 pixels |
| Median inter-frame error, relative to the real crown's coverage | 6.5% | 11.3% |
| Median inter-frame error while the same atlas frame stayed selected | 6.1% | 10.8% |
| Median inter-frame error at an atlas-frame switch | 22.6% | 22.1% |

![The two production leaf silhouettes and their flat and depth-aware atlas controls from the same shoreline camera](media/oak-depth-trial/coverage.png)

Overlap is the sum of fractional-pixel coverage in common divided by the union. Motion error is the sum of the absolute discrepancy between the candidate and mesh coverage changes across consecutive poses, divided by the current mesh's covered area. It measures changed pixels relative to the crown area, so 11.3% here does not mean that the same fraction of all screen pixels changed. The registered masks are displayed enlarged to expose their gaps. [Matched capture recipe and receipt](media/oak-depth-trial/capture.json) · [Per-pose and blocker results](media/oak-depth-trial/results.json)

The result stays in the benchmark. The ordinary coastal scene keeps its woodland meshes. Improvements must preserve gaps in motion even within a single atlas view, as well as at view changes. Candidate suggestions based solely on blending frame directions would still need the same fixed-direction control. The isolated material capture also showed a large lighting difference, so this trial does not establish parity in leaf color or radiance. It supplies no full-frame performance result.

## Reproduction

Use the [atlas build instructions](../bench/transport/oak-impostor-bake/README.md) on the recorded source. Place the generated atlas directory at the local Vite public path `/oak-depth-atlas/`. It is only needed for the experiment. Run Vite with the project’s dependencies and installed private fleet, then run the native capture and scorer.

```powershell
node bench/transport/oak-depth-native.mjs http://127.0.0.1:5198/ bench/results/oak-depth-native full
python bench/transport/oak-depth-score.py bench/results/oak-depth-native
```

The fixture checks the native adapter and uses the exact scene camera and canonical crown transforms. The 17-pose orbit holds the full-frame camera lens fixed. It compares the change in leaf coverage against the change of the aligned mesh control. The test does not benchmark the full tour or include wind, shadows or neighboring geometry. Nearby opaque intersections are covered by the isolated blocker test.
