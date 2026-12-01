# Phone rendering repair — 1 December 2026

## Report and scope

The owner reported a portrait phone view with a black sky, missing road/terrain, patchy vegetation and visible cars, while the UI reported roughly 18 FPS. The large caption, adapter notice and four-column visible portion of the view strip also obscured much of the scene. This is a real rendering failure; the frame rate alone does not explain the missing surfaces.

PR #1 was merged into `main` as `364b49ca836d4bc349bd49bcca2e6fd78647ecac` before this follow-up. It contains the recovered CSM camera fix and independently verified instanced-motion correction. The phone screenshot does not contain its build ID, so its exact source cannot be inferred from the pixels.

## Changes

### Explicit mobile profile

`src/renderer/render-profile.ts` owns the settings used by both the browser and native diagnostic. A valid `quality` query always takes precedence. Otherwise a touch/coarse-pointer viewport with a minimum dimension of at most 820 CSS pixels selects mobile once at startup. Empty adapter metadata does not influence this choice. The interface labels the active profile and diagnostics record the selection reason.

| Setting | Full quality | Inspection | Mobile preview |
| --- | --- | --- | --- |
| Authored geometry, materials, sky and motion | Retained | Retained | Retained |
| Scene antialiasing | TRAA | 4× MSAA | 4× MSAA |
| Screen GI, velocity MRT, temporal history | On | Off | Off |
| Bloom | On unless diagnostic | Off | Off |
| Shadow cascades | 3 | 3 | 1 |
| Shadow map size per cascade | 2048² | 2048² | 1024² |
| Shadow reach | 360 m | 360 m | 160 m |

Mobile allocates one twelfth as many sun-shadow texels and avoids two shadow scene passes plus the screen-space/temporal chain. This is a workload configuration, not a measured phone speedup. It trades distant shadow detail and screen-space indirect light for a simpler preview. The full-quality benchmark remains unchanged. Changing profiles reloads the scene so old shadow shaders cannot remain active under a new label.

### Rendering failures cannot masquerade as readiness

Pinned Three.js r181's `WebGPUPipelineUtils` captures some GPU pipeline errors in its own scopes, reports them through `THREE.error`, and resolves compilation. Its backend can then skip the failed draws. BIOTA previously collected only uncaptured errors and treated a resolved compile plus one JavaScript render call as success.

The new validator checks validation, internal and out-of-memory scopes, waits for submitted GPU work, and captures Three's supported error logging hook. It preserves the original messages and prior logging. It rejects startup even when Three's compilation promise resolves. Scope cleanup runs after callback and queue failures. Runtime errors stop the render loop and offer a compact report plus an explicit alternative profile. A sticky failure flag prevents asynchronous startup or weather completion from making the failed renderer ready again.

This proves a failure-handling defect in the old application. It does **not** establish which shader or device behavior caused the supplied phone screenshot.

### Touch layout and diagnostics

- Six views appear together in a 3 × 2 portrait grid, with touch-sized controls.
- A compact caption leaves more of the rendered scene visible; short landscape layouts use a single six-view row.
- Touch hints describe drag and pinch; safe-area padding and scrollable settings handle small screens.
- Hide/show controls work without a keyboard.
- Adapter classification moves into diagnostics instead of covering the scene.
- The device report omits per-instance matrices and includes at most 240 recent raw frames, build/adapter/browser data, exact errors, actual dimensions and render profile. Full benchmark export remains separate.
- Draw counts now use the actual per-frame counter. Historic `renderInfo.calls` values were lifetime render invocations and remain unchanged.

## Verification and remaining limits

The 55-test suite, TypeScript and production build pass. A deliberate invalid WGSL shader through native Dawn confirms that Three's compile can resolve while the new startup validator rejects readiness and retains the error. The probe is a software correctness regression, not a hardware benchmark.

A portrait V0 check at 390 × 740, full quality with normal bloom and three advancing-time frames, renders a complete sky, road, cars and terrain through SwiftShader. It does not reproduce the phone's partial-black output. This short sequence is not a temporal convergence or motion acceptance test.

The [mobile evidence bundle](../public/evidence/mobile/README.md) preserves portrait road and coastal renders from clean published source `cde0751086b8b9c76e01986bbe7c2ad00facefa9`, their raw settings/source hashes, the deliberate shader-failure regression and a labeled responsive UI fixture. Both scene captures completed without shader, geometry or asset errors; an independent audit matched every captured source hash to that Git commit. The road uses three advancing-time frames and the coast uses two, both at 390 × 740. The UI fixture checks 390 × 844 and 667 × 375.

Native scene execution, browser layout and phone behavior are distinct checks. The available cloud browser has no usable WebGPU/WebGL context; the owner's phone and target desktop GPU have not been measured here. Reference parity and formal hardware performance remain open.

## Reproduce

```sh
npm test
npm run build
npm run bench:startup
npm run bench:offscreen -- --width=390 --height=740 --preset=V0 --weather=sunset --quality=mobile --frames=3 --motion-step=0.03333333333333333 --save-at=3
```

When necessary, set `BIOTA_VULKAN_ICD` to an already installed Vulkan ICD for the native checks. This affects the native process only. No browser flags or owner workstation access are needed.

Open the live site with `?quality=mobile&preset=V0`, then compare `?quality=high&preset=V0`. If the phone still fails, its **Download diagnostics** action preserves the exact failure and served build. A new same-device report is required before claiming that particular failure resolved.
