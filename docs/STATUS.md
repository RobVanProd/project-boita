# BIOTA status

## Acceptance state

**Working implementation; reference parity UNVERIFIED. Current images remain below the supplied reference. Hardware performance is BLOCKED in the available execution environment.**

The cloud browser provides neither a usable WebGPU adapter nor a WebGL 2 context. The connected-browser tool also reports that an originating browser context is unavailable. These are observed access limits, not renderer frame rates. The owner's Linux machine reserved for another rendering project was not used.

The actual Three.js/TSL scene has now rendered through native Dawn and SwiftShader, including full-quality cascaded shadows, screen-space indirect light and temporal AA. These are explicitly **SOFTWARE_DIAGNOSTIC** images. They establish that the tested shaders can execute and provide useful image review; they do not establish interactive browser speed, hardware correctness, temporal acceptance or parity.

## Implemented

- Pinned dependencies, reproducible TypeScript/Vite build, explicit adapter/device ownership, actual-backend verification and fail-closed hardware classification.
- Six reference-category views, an additional continuous review route, free camera, weather/wind/exposure controls and evidence export.
- A 330 m connected road with 3.45 m lanes, graded service lot, original buildings, docks, shore-access ramp, utility wires and purposeful small props.
- Continuous traffic, steering and wheel motion based on route geometry, moving chase/cabin views and measured cabin clearance.
- Photographic CC0 ground/asphalt source maps with checksums, world-scale material blends and aligned normal-map tangent axes.
- Instanced palms, oaks, shrubs and ground cover, original leaf-cluster textures, rooted shared wind and explicit previous deformation positions.
- Shared CPU/TSL water waves, depth-dependent absorption/refraction, an actual submerged sandbank, wave-following launch and aging world-space wake.
- A calibrated analytic Preetham sky shared by background and reflection capture, three sun-shadow cascades, distance haze, screen GI and temporal resolve.
- Raw frame telemetry, rejection of software/unknown-adapter performance claims, deterministic camera/weather cases and a user-local benchmark runner.
- On-demand scene manifests with world transforms, authored bounds, instances and materials. Missing LOD/collision/probe support is marked explicitly rather than invented.

## Current evidence

The production build passes. The current 27-check suite passes, including analytic wave derivatives against independent finite differences, source-byte integrity, geometry corruption detection, continuous vehicle motion, cabin clearance and retention of old frame stalls in evidence.

Native high-quality diagnostic frames have completed with no shader, geometry or asset validation errors for the coastal view, pedestrian view, chase view and shallow-water view. Captures use 960 × 540 output and several fixed-time temporal frames during iteration. Each native run records exact source hashes, camera, adapter and errors. This resolution and software adapter cannot satisfy the native 1920 × 1080 hardware gate.

Image review has already led to concrete fixes: fuller crowns, grass instead of rock-like turf, a continuous shore-access ramp, curved car panels, corrected boat framing, a visible sandbank, removal of excess water clearcoat, filtered unresolved wave normals, shared sky/exposure calibration and removal of cloud-projection columns. These changes improve the prototype; they do not close the acceptance gates.

## Open visual and engineering gates

| Gate | State / remaining work |
| --- | --- |
| Reference visual quality | Below target: vehicle/plant art, water spectrum, seabed detail and local light transport still need improvement |
| V0–V5 weather matrix | Individual software frames exist; complete hardware matrix and independent visual scoring still required |
| V6 and motion stability | Continuous route implemented; video inspection for shadows, alpha coverage, wind, wake and history remains open |
| Native 1080p, p95 ≤33.3 ms / p99 ≤50 ms | BLOCKED until identified hardware WebGPU runs; no measured hardware FPS claim |
| Indirect illumination | Sky PMREM plus screen GI; no calibrated spatial probe field or matched path-traced comparison |
| Moving-cloud coherence | Visible clouds move; reflection environment refreshes on weather changes, not every cloud movement |
| Vegetation LOD / impostors | Not implemented; current geometry is instanced detailed meshes |
| Water optics | Shared bathymetry and waves implemented; remaining regular patterns and weak seabed visibility are under review |
| Scene contract | Authored bounds/material/instance export exists; full object provenance linkage, collision proxies and LOD error data remain incomplete |
| Parity / exceeding the reference | UNVERIFIED; no selected screenshot or successful build can establish it |

Keep the slice compact. Continue from the weakest visible reference dimension and keep software evidence separate from hardware acceptance.
