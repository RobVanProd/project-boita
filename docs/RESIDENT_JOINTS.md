# Continuous clothing and limbs on the coastal street

**The CPU-deformed version remains a study.** Both matched views improve the leg and sleeve shape. All three foreground tours miss the 30 fps rolling-window limit. The released figures remain the pacing control.

The sidewalk resident's trousers now bend through a continuous knee. The shirt cuff and forearm meet across a single surface, with a separate colour at the cloth hem. At noon the cuff reads as an opening in the sleeve. In the wet rear-quarter view the knee reads as a bend in the fabric. The paired images use the same time, pose, camera, weather, exposure and production fleet. [Native captures and fingerprints](media/resident-joints/paired.json)

![The same resident at noon and in wet weather, before and after the joint change](media/resident-joints/comparison.jpg)

Each leg or arm is a closed tapered surface built around the same animated joints used for the gait and work poses. A shared tangent through each knee or elbow guides the rings, and the normals follow both the circumference and the length of the limb. Cloth ends and sleeve hems use the existing character colours. The mesh uses its previous vertex positions between drawn poses. The regressions verify closed edges, finite unit normals, exact return to a saved pose and the full resident foot-contact cycle. [Registered poses](../bench/transport/resident-joints-poses.json) · [Resident regression tests](../tests/pedestrians.test.ts)

The native V2 still included the walking resident in the ordinary street. The registered repair-bay camera was obstructed by the boat. Its capture remains in the receipt. The two ordinary V2 noon recordings decoded to 120 and 102 frames over approximately 5.9 seconds. Their largest recorded presentation gaps were 652 and 711 ms. The image recordings establish the views and gait samples. Ordinary route timing uses an independent capture without video recording.

An independent review of both paired stills found continuous elbow and knee contours, a cleaner sleeve opening and the same foot placement. The small shoulder-cap ridge, simplified hands and shoes remain visible at this close distance. Foot contact over a complete gait cycle is tested separately from the stills.

## Pose update and draw cost

The renderer-free comparison alternates the original and candidate in four blocks using the same 1,440 sampled poses per build. Following direct ring-normal evaluation, median pose update is 0.199 ms, versus 0.067 ms originally. The p95 values are 0.290 and 0.098 ms. The groups contain 29,716 resident triangles in the candidate and 29,884 originally. The clothing batch adds four scene and shadow submissions in each measured camera. [Every CPU update sample](media/resident-joints/pose-cost.json) · [Native draw totals](media/resident-joints/paired.json)

The ordinary three-run wet tour used the same High profile, resolution, fleet and 60-second route as the published `d1c0706` timing. The slowest ten-second windows were 27.55, 29.35 and 29.65 fps in this trial. The shoreline control's lowest was 30.35 fps. The new first traversal averaged 28.85 fps in seconds 35–55. Its median render submission during that section rose from 28.6 to 31.1 ms across the two sessions. This comparison leaves the exact source of the added submission time unresolved. The study moves current positions, normals and previous positions as three dynamic vertex attributes. The next trial will send the smaller ring frames to the shaders and hold the resulting surface to this visual reference. [All recorded intervals](media/resident-joints/frames.csv.gz) · [All ten-second windows](media/resident-joints/rolling-10s.csv.gz) · [Per-run timings](media/resident-joints/timing.json) · [Ordinary shoreline control](COASTAL_RELEASE_PACING.md#native-pacing-with-the-surface-breakers)

## Compact shader deformation

A second study sends the centre and two radius vectors of each clothing ring to the shaders. The current and preceding frames occupy one 32,256-byte texture. The first study updated 145,152 bytes of positions, normals and previous positions. The shader reconstructs the same surface and updates the vertex normal across the limb. Median renderer-free pose update fell from 0.203 to 0.077 ms in the paired comparison. Native noon and wet views hold the same camera, tone mapping, sky and world pose. Their registered close crops differ by 0.68 and 0.08 mean absolute 8-bit RGB codes across all crop pixels, respectively. [Original versus compact native renders](media/resident-rings/comparison.jpg) · [Pose timings](media/resident-rings/cpu-sweep-comparison.json) · [Native comparison](media/resident-rings/native-comparison.json)

All three ordinary native 1080p tours on source `d53534b` pass, including all 6,624 ten-second windows. The slowest windows were 32.30, 31.75 and 32.20 fps. P95 was 33.4 ms on each run with the registered 0.2 ms allowance. [Raw tour intervals](media/resident-rings/frames.csv.gz) · [All rolling windows](media/resident-rings/rolling-10s.csv.gz) · [Timing and provenance](media/resident-rings/timing.json)

The focused station remains a release gate. A repeat of the released source and the compact candidate missed both first-traversal percentile limits and the warmed p95 limit on the same workstation. The warmed runs covered 27.67–28.45 fps for the repeat control and 27.78–28.33 fps for the candidate. All 480 camera, fleet and detail witnesses match exactly. Each first traversal missed a callback at pose 115 after approximately 43 ms of simulation and submission followed by a 60–61 ms gap. The control interval was 100.0 ms and the candidate interval 116.6 ms. The single paired repeat shows comparable warmed delivery and leaves the longer candidate interval unresolved. The compact build stays experimental while the shared station failure is traced. [Compact station receipt](media/resident-rings/station-first-playable.json.gz) · [Repeat of the released station](media/resident-rings/station-repeated-control.json.gz) · [Isolated source](media/resident-rings/ring-sweep-source.zip)

## Reproduce

Use a clean `830c0ee` checkout and apply `cpu-sweep.patch` from the archive to a separate checkout. Both use the same locally installed fleet. The archive records the exact native module digests. The underlying capture outputs retain the separate views and native motion clips. [Study source archive](media/resident-joints/cpu-sweep-source.zip) · [Registered evaluation](media/resident-joints/registration.md)

```powershell
$env:BIOTA_ADDITIONAL_POSES = Join-Path $PWD 'bench/transport/resident-joints-poses.json'
$views = 'sidewalk-resident-noon','sidewalk-resident-wet','mechanic-repair-bay','still-V2-noon','V2-noon'
node bench/transport/holdout-capture.mjs $originalUrl $originalOutput $originalBundle @views
node bench/transport/holdout-capture.mjs $candidateUrl $candidateOutput $candidateBundle @views
node --import tsx bench/transport/resident-pose-cost.mjs $originalCheckout
```
