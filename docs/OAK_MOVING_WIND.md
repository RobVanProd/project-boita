# Station oak at a second wind phase

At 43 s the photographed oak's wood corners have moved a median 24.6 mm from their registered 42 s positions. Its leaf corners have moved a median 26.6 mm. An independent calculation from the indexed rest mesh and wind field predicted the SHA-256 of the complete 6,024,000-byte native geometry export. Both poses matched exactly. The camera, skylight, sun, four material images and the 4,518,048 bytes outside the two position attributes also matched. The separate full-street export captured 297 changed object matrices across the same 749 objects.

![The same 32-pixel square at the two wind phases with wood gained and lost highlighted](media/oak-current-reference/wind/phase-silhouette.png)

| Registered sensor region | Pixels | Wood at 42 s | Wood at 43 s | Gained | Lost |
|---|---:|---:|---:|---:|---:|
| Full 320 × 180 sensor | 57,600 | 12,499 | 12,458 | 399 | 440 |
| Fixed bark comparison | 8,440 | 8,440 | 8,437 | 0 | 3 |
| Independent 32 × 32 shutter tile | 1,024 | 516 | 523 | 11 | 4 |

The tile spans columns 264–295 and rows 56–87. It contains 415 pixels of the historic high-confidence bark region and 516 pixels of visible bark in the original native camera. The future radiance comparison retains all 8,440 fixed samples, including the three that changed coverage. The image above measures where wood appears. The comparison of light reaching those surfaces awaits an independent Cycles rendering of the new full street.

| Geometry package | 42 s SHA-256 | 43 s SHA-256 |
|---|---|---|
| Hero mesh | 6b8e7c9e29457f2f51d45e6555e4cd665d5034a3952713c919e310663cd15f88 | 9437914dd958439e84b0b7e736e84ff3e1c9cdd531e1c3e6fde988679e1e79fa |
| Full street and material donor | 230eb724f69c8e17cae271d3517fec57a7d8e3a83bb06d35cfda76e92a04d239 | d33e09b98f879ebbfdddf46934707e52e999e54bb1362b38c271e16b50b3b16b |

Both captures use ordinary release source ed73a172881c608efd596c00f3d323b45a15834b and decoded lighting field 1f5bdd09a3e6b43971379524920719457a9a486900eb26b86a7c0fc43ee84d33. The dedicated 43 s diagnostic bundle is 30dabff6fbedec683dceaeb3478749ae005b11bfe84faa5f928245414696ea76. The receipt also records the manifests, input digests and camera equality. The full local exports include the private licensed fleet. [Download the input and coverage receipt](media/oak-current-reference/wind/phase-inputs.json).

## Reproduction

Use a separate local harness with the source checkout at ed73a17. Copy the following original files under bench/transport to their harness names, then apply the archived export patch in that harness. The 43 s diagnostic explicitly samples the current atmosphere clock. The receiver overlay also enables the previously tested chart attachment. Run Vite with the clean release checkout as the current working directory so its Git provenance resolves to ed73a17. [Download the harness patch](media/oak-current-reference/wind/phase-export.patch).

| Original file | Harness copy |
|---|---|
| oak-study.ts | .oak-timed-study.ts |
| oak-study-build.mjs | .oak-timed-build.mjs |
| oak-study-capture.mjs | .oak-timed-capture.mjs |
| export-surround.mjs | .oak-timed-export.mjs |
| oak-atlas-control.ts | .oak-transition-overlay.ts |

Regenerate the prediction before capturing the new phase. Set BIOTA_DONOR_EXACT=1 and BIOTA_OAK_POSE_SECONDS=43 for the donor exporter and camera study. Provide the verified module SHA to the donor command. Use the ordinary V2 street and the same overcast medium-distance oak camera as the registered static comparison.

```powershell
python bench/transport/oak-wind-preregister.py $priorRun $phaseRun
node $harness/bench/transport/.oak-timed-export.mjs $studyUrl $donorDirectory overcast $moduleSHA
node $harness/bench/transport/.oak-timed-capture.mjs $studyUrl "$phaseRun/frozen" lighting overcast
python bench/transport/oak-street-receipt.py $donorDirectory $cleanRelease "$phaseRun/donor-receipt.json"
python bench/transport/oak-wind-register.py $phaseRun $priorRun --module-sha $moduleSHA
python bench/transport/oak-wind-inputs.py $priorRun $phaseRun $evidenceDirectory
```

The next stages hold the current and preceding vegetation clocks at 43 s, repeat the native shutter until its readbacks agree, and compare the 42 s chart against two independent 4,096-sample, eight-bounce references for the 43 s scene. A three-pixel guard sends 1,444 primary pixels through the shutter tile and 15,565 through the full bark mask. The remaining full-street BVH and all secondary light paths are required. The resource guard checks free physical memory and free commit at 300 ms intervals and enforces 9 GiB at admission and 1 GiB while rendering. The nine accepted static regions keep their earlier registration. [Static oak reference](OAK_CURRENT_STREET_REFERENCE.md) · [Previous-wind shutter control](OAK_TRANSITION_AND_COST.md).
