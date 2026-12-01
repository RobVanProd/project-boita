# Mobile repair evidence

These are **software correctness diagnostics and browser layout checks**, not captures from the owner's phone or hardware performance measurements. The supplied phone's exact partial-black failure has not been reproduced here.

## Rendered scene

Both native captures use clean published source `cde0751086b8b9c76e01986bbe7c2ad00facefa9`, the actual scene and mobile profile, sunset, 390 × 740, time 42 with 1/30 s steps, and SwiftShader. Source hashes match the Git commit and stayed unchanged during each run. No shader, geometry or asset errors were reported.

| Capture | Evidence |
| --- | --- |
| V0 road, third advancing-time frame | [PNG](mobile-road.png), [raw diagnostics](road-diagnostics.json) |
| V3 coast, second advancing-time frame | [PNG](mobile-coast.png), [raw diagnostics](coast-diagnostics.json) |
| Artifact hashes and independent Git-source audit | [report.json](report.json) |

These very short sequences check execution and visible completeness. They do not pass a motion suite, establish fine-leaf stability, or measure phone FPS. Mobile deliberately omits screen GI/temporal AA/bloom and uses one 1024²/160 m shadow cascade; full quality remains separately available.

```sh
npm run bench:offscreen -- --width=390 --height=740 --preset=V0 --weather=sunset --quality=mobile --frames=3 --motion-step=0.03333333333333333 --save-at=3
npm run bench:offscreen -- --width=390 --height=740 --preset=V3 --weather=sunset --quality=mobile --frames=2 --motion-step=0.03333333333333333 --save-at=2
npm run bench:startup
```

Set `BIOTA_VULKAN_ICD` to an existing Vulkan ICD when needed. The native harness uses the same checked asset bytes, with native image/canvas decoding as described in the validation contract. Large scene instance manifests are reproducible outputs and are not duplicated in this compact bundle.

## Failure handling and layout

[startup-validation.json](startup-validation.json) records a deliberate invalid shader. Three resolves compilation, while BIOTA refuses readiness and preserves both the original shader error and the pipeline error consumed by Three's internal scope. Its PASS means the **expected failure was detected**.

[ui-layout.jpg](ui-layout.jpg) shows exact source HTML/CSS at 390 × 844 and 667 × 375 in an explicitly labeled UI-only fixture. Touch hints and hide/restore handlers are simulated there; it does not render a substitute scene. All six camera controls stay within each viewport, and the settings panel scrolls. [no-adapter-diagnostics.json](no-adapter-diagnostics.json) comes from clicking Download diagnostics in the actual app after startup failed in the cloud browser. Its original development-build provenance is preserved.

See [the repair record](../../../docs/MOBILE_REPAIR_2026-12-01.md) for the source changes and unresolved device check.
