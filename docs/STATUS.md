# BIOTA status

## Acceptance state

**Reference parity has not been achieved. The current scene remains below the supplied images. Hardware performance is BLOCKED in the available execution environment. Formal visual and motion acceptance remain UNVERIFIED.**

The cloud browser provides neither a usable WebGPU adapter nor a WebGL 2 context. The connected-browser tool reports that an originating browser context is unavailable. These are observed access limits, not frame-rate measurements. The owner’s Linux machine reserved for another rendering project was not used.

The actual Three.js/TSL scene renders through native Dawn and SwiftShader, including the full-quality cascaded shadows, screen-space indirect light and temporal AA. These outputs are explicitly **SOFTWARE_DIAGNOSTIC**. They establish shader execution and support image review; they do not establish interactive browser speed, target-hardware correctness or reference parity.

## Implemented

- Pinned dependencies, repeatable TypeScript/Vite build, explicit adapter/device ownership, actual-backend verification and fail-closed hardware classification.
- Six reference-category views, a continuous review route, free camera, weather/wind/exposure controls, image capture and evidence export.
- A 330 m connected road with 3.45 m lanes, a service lot with grounded curved entrances, original buildings, docks, shore access, utility wires and small props.
- A licensed detailed hero coupe with an actual cabin, wheel/steering motion and continuous chase/cabin camera rigs. Supporting vehicles follow the same paved loop without camera-dependent respawning.
- Photographic CC0 ground/asphalt maps with checksums, physically scaled material blends and aligned normal-map tangent axes.
- Original palms, oaks, shrubs and ground cover, plus four CC0 scanned coastal trees. Rooted wind and instance-correct prior deformation positions support temporal reprojection. Wind currently uses each plant prototype's local coordinates; a common spatial field remains unimplemented. The 122,000 grass clumps use spatial instance cells.
- Coverage-adjusted leaf mipmaps and documented residual coverage error. The licensed tree uses a static 95,000-triangle reduction; this is not a runtime LOD system.
- Sixteen geometric water waves and sixteen normal-scale components, depth-validated refraction, channel-dependent absorption/scattering, a continuous submerged sandbank, wave-following boat and aging world-space wake.
- Calibrated analytic sky, sparse projected clouds, three sun-shadow cascades, distance haze, sky reflections, screen GI and temporal resolve. Fixed-time capture sets cloud time before building the reflection environment.
- Gradual wetting/drying when changing weather interactively. Benchmark API and startup presets use immediate wetness snapshots for repeatability.
- Required glTF textures must contain decoded pixels before either imported model can become ready. Missing images fail visibly rather than silently removing material detail.
- Raw timing evidence, complete stall retention, clean-build provenance checks, native source hashes before/after capture, and rejection of software/unknown-adapter performance claims.
- Scene manifests with authored bounds, transforms, instances and material records. Missing LOD/collision/probe fields remain explicitly unsupported.

## Development evidence

The 55-check automated suite and production build pass. Tests cover actual imported bytes and physical dimensions, required-texture failure, continuous route geometry, cabin clearance, forecourt grading, grass exclusion, wave derivatives, alpha coverage, geometry corruption and timing/build-provenance rejection. Recovery tests also cover CSM camera ownership, temporal jitter, renderer depth conventions before first render, parented-camera/lens updates, sparse frame readback and a default-off palm-fold experiment. Mobile tests cover explicit quality overrides, profile budgets, bounded diagnostic export and startup rejection of asynchronous GPU failures, including errors consumed by Three's own scopes.

The owner's phone screenshot shows a partial black scene at approximately 18 FPS. The [mobile repair](MOBILE_REPAIR_2026-12-01.md) adds a visible compact-touch rendering profile, touch controls and reliable GPU error reporting. Its exact device-specific failure is not reproduced in the available software renderer; successful desktop/native captures do not certify the phone. Unknown adapter metadata remains allowed for viewing and ineligible for hardware claims.

The interrupted shadow-camera work has been reconstructed. A native signed-velocity probe then found a separate instance-coordinate error: stationary transformed plants reported false motion as large as 0.193237 NDC. The corrected helper gives zero stationary velocity and preserves independently calculated mesh/local-deformation motion, including negative motion and the large-instance path. All seven probe cases pass from clean published source. Separate production water/foam graph probes pass as well. These are small native GPU checks, not full moving-scene acceptance.

[The recovery record](RECOVERY_2026-12-01.md) contains the completed controlled 1080p comparison. At matched 16- and 65-frame history, the corrected scene retains palm fronds, broadleaf clusters and grass that were heavily perforated by background history in the CSM-only capture. The CSM-only defect remains after 65 frames; extra settling alone does not solve it. The corrected run completed from clean published source with unchanged hashes and no shader, geometry or asset errors. The baseline's original dirty flag is retained alongside an independently passing tracked-source audit. The [committed evidence](../public/evidence/recovery/report.json) and `/review.html` page expose the images and settings. Adjacent late frames still vary on fine foliage; no convergence claim follows from the 65-frame count. Browser still capture defaults to 64 frozen settling frames, with the count recorded explicitly.

Native diagnostic renders have exercised the road, overhead, pedestrian, coastal, shallow-water and cabin categories during development. The integrated road comparison reached native 1920 × 1080 with sixteen fixed-time frames. The inspection path also rendered the new water depth/refraction logic under 4× MSAA without reported validation errors. These are individual software runs, not the complete hardware weather matrix.

Image review produced concrete corrections: the actual detailed coupe/cabin, fuller plant geometry, dense physically narrow grass, leaf mip coverage, graded access and forecourt junctions, continuous boat framing, a visible sandbank, irregular water components, and removal of cyan/black refraction artifacts. The near-car framing now permits a clearer material and contact review.

The volumetric-cloud experiment was rejected. Its first version terminated externally before readback; the texture-based version ran but showed obvious horizontal bands in both the road and coastal images. The runtime restores the cleaner projected-cloud baseline. [Experimental source and findings](experiments/README.md) remain available so a successful compile cannot be mistaken for a successful visual result.

Development captures live under ignored `bench/results/`; their diagnostics distinguish dirty source, changed files and exact settings. A release evidence bundle must identify the exact clean source commit separately from any later documentation commit. Selected images cannot establish motion stability or real-time performance.

## Open gates

| Gate | State and remaining work |
| --- | --- |
| Reference image quality | Below target. The large temporal foliage holes are substantially reduced in matched 16- and 65-frame diagnostics. Fine palm edges, coarse/repeated crowns, abrupt grass distribution, building detail and local lighting still need work. |
| V0–V5 weather matrix | Individual software views exist. The complete hardware matrix and independent visual scoring remain required. |
| V6 and temporal stability | Continuous route and prior-position paths exist. Full-length camera, wind, shadow, wake and disocclusion inspection is not accepted. |
| Phone rendering | Compact touch profile and responsive controls implemented. The owner's partial-black failure still requires a same-device recheck; no phone FPS improvement is claimed. |
| Native 1080p, p95 ≤33.3 ms / p99 ≤50 ms | BLOCKED until identified hardware WebGPU runs. There is no measured target-hardware FPS claim. |
| Indirect light and reflections | Sky PMREM plus screen GI. No calibrated spatial probe field, arbitrary offscreen object reflection or matched same-scene path-traced reference. |
| Atmosphere | Analytic sky, projected clouds and distance fog. Volumetric clouds failed the visual experiment; moving-cloud shadows and continuous reflection refresh are absent. |
| Vegetation LOD / impostors | Not implemented. Current detailed meshes and grass cells do not satisfy projected-error or directional-impostor gates. |
| Water optics | Depth and surface geometry agree, and visible refraction failures were corrected. Seabed detail, foam breakup, offscreen refraction and full-motion stability still need review. |
| Scene contract | Authored bounds/material/instance export exists. Complete object provenance linkage, collision proxies, stitched terrain transitions and LOD error data remain incomplete. |
| Comparable or better than the reference | Not achieved. Formal acceptance needs the prescribed visual, motion and hardware evidence; no selected still or successful build closes it. |

Keep the slice compact. Continue from measured visual failures, and keep software diagnostics separate from hardware acceptance.
