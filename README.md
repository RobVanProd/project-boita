# BIOTA — Tidewater Reach

An original, interactive coastal rendering study in TypeScript, Three.js and WebGPU. Explore a **330 m coastal road**, a weathered service yard, a small working marina, coastal vegetation and shallow water, with a detailed licensed hero coupe.

The target is the graphical fidelity and believable motion described in [the engineering specification](docs/BIOTA_AGENT_SPEC.md). **This repository does not establish GTA VI parity.** Hardware performance and independent visual acceptance remain open. Read [STATUS](docs/STATUS.md) before interpreting a screenshot or measurement.

## Run

Use Node.js 22.12+ or 24 and a current desktop browser with WebGPU and graphics acceleration.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The normal path requests a WebGPU adapter, passes that exact device to Three.js and checks the actual backend after initialization. It refuses an implicit WebGL fallback. The error screen offers an explicitly labelled compatibility preview if the browser supports WebGL 2. Neither software rendering nor compatibility mode can pass the hardware benchmark.

```sh
npm test
npm run build
npm run preview
```

Production output is in `dist/`. The fifteen CC0 source material maps are committed; the scene does not fetch asset data from Poly Haven at runtime. `scripts/fetch-assets.py` can restore those source assets and verifies the provider checksums before updating the SHA-256 register. The two turf layers share one roughness map to respect WebGPU's baseline sampler limit.

## Explore

| Control | Action |
| --- | --- |
| Drag / scroll | Orbit the view / change distance |
| One-finger drag / pinch | Orbit / change distance on touch screens |
| W A S D or arrow keys | Move the free camera |
| Q / E; Shift | Descend / ascend; move faster |
| 1–6 | Coast, road, pedestrian, overhead, shallows, cabin |
| Space | Pause / resume environmental time |
| H | Hide / show the interface |
| Alt+D | Show renderer diagnostics |
| Environment | Weather, wind, exposure, quality, evidence export |
| Take the tour | Follow a continuous 60-second ground-to-water-to-aerial route |
| Camera icon | Save the actual scene framebuffer |
| Sound icon | Enable optional locally synthesized coastal ambience |

The road and cabin presets follow the moving hero car. World phase persists across view changes. Traffic follows a closed, paved route with wheel rotation and steering tied to actual path distance and curvature. The boat samples the same gravity waves used by the visible sea; its wake remains in world space. A continuous submerged sandbank uses the same depth function for terrain and water absorption.

## Rendering

- Pinned **Three.js 0.181.2** with `three/webgpu`, TSL and a half-float post pipeline.
- Full quality: physically based materials, three blended sun-shadow cascades, Preetham sky, sky PMREM, screened indirect light and temporal reprojection AA, restrained highlight bloom.
- Explicit inspection quality: the same authored scene with MSAA and no screen GI or temporal resolve. This setting cannot satisfy the full-quality performance gate.
- Explicit mobile preview: the same authored geometry, sky, materials and motion with 4× MSAA, one 1024² sun-shadow cascade reaching 160 m, and no screen GI, temporal resolve or bloom. Compact touch screens select it on first load; the visible profile label and diagnostics record that choice. Explicit `quality=high` always wins. Changing profiles reloads the scene so shadows and post-processing agree.
- Photographic CC0 ground/asphalt materials, original deterministic surface maps, world-scale terrain layers, graded pads and curb/road geometry.
- Coastal vegetation with rooted wind deformation, instance-correct previous positions, coverage-adjusted leaf mipmaps and 64 m grass instance cells. Wind currently acts in each plant prototype's local coordinates; a common spatial wind field remains future work. Four licensed scanned trees supplement the original plant geometry. Thin-leaf diffuse transmission is approximate, with documented coefficients.
- Multiscale analytic coastal water, physically based transmission, channel-dependent absorption, shoreline foam, buoyant boat motion and aging wake ribbons.

These are implemented systems, **not claims of validated optical accuracy**. The atmosphere combines a baseline analytic sky, sparse projected clouds and distance fog. A ray-marched cloud experiment produced visible banding and was rejected; its source and findings are preserved in [experiments](docs/experiments/README.md). Volumetric clouds, cloud shadows and continuous reflection refresh remain absent. Reflection fallbacks do not include arbitrary offscreen objects. Runtime mesh LOD, octahedral impostors, a calibrated probe field, asset streaming and path-traced same-scene diagnostics remain future work.

## Repeatable captures and benchmarks

The application exposes `window.__BIOTA__` for the repository's local capture runner. Camera presets, reference labels and the weather matrix live in `bench/presets.json`. See [VALIDATION](docs/VALIDATION.md) for the complete commands and protocol.

```sh
# The browser installation is for your own workstation, not needed by the website.
npx playwright install chromium
npm run build
npm run preview
# In another terminal, against the preview URL printed above:
npm run bench -- --url=http://localhost:4173 --mode=capture
npm run bench -- --url=http://localhost:4173 --mode=benchmark
```

The performance gate requires a clean source commit matching the served build, native 1920×1080 internal/output resolution, full quality, identified hardware WebGPU, ten seconds of warm-up and three runs of at least sixty seconds. The initial objective is p95 ≤33.3 ms and p99 ≤50 ms. These are targets, not measurements from this repository's implementation session. Raw GPU timings and resident driver memory remain `null` where unavailable.

Useful URL settings: `?preset=V4&weather=noon&time=42&freeze=1&diagnostic=1&hideUI=1`. `quality=inspection` and `compat=1` explicitly select diagnostic alternatives; exported evidence records them.

For phones, use `?quality=mobile`; choose **Environment → Full quality** to compare the complete desktop pipeline. All six views remain visible in portrait, and **Hide controls** leaves an accessible **Show controls** button. Adapter classification is inside Environment diagnostics. The ordinary **Download diagnostics** action exports a compact device report, including recent timings and exact GPU errors; full benchmark evidence remains available through the documented runner. See [mobile repair notes](docs/MOBILE_REPAIR_2026-12-01.md) for the screenshot investigation and its limits.

The 1 December renderer recovery fixes a measured false-motion defect in instanced vegetation and rocks, plus CSM camera/jitter handling. Open `/review.html` in the app preview for the matched native 1080p before/after images; that page works without WebGPU. The [recovery record](docs/RECOVERY_2026-12-01.md) explains the findings and remaining limits, and the [evidence bundle](public/evidence/recovery/) preserves the PNGs, source audits and native probe results. These software captures do not establish hardware speed or reference parity.

## Structure

| Path | Responsibility |
| --- | --- |
| `src/renderer/` | Adapter ownership, backend checks, image pipeline |
| `src/atmosphere/` | Shared sun, sky, fog, weather and environment capture |
| `src/materials/` | Asset loading, color spaces and load evidence |
| `src/world/` | Graded terrain, road, buildings, docks, vehicles and traffic route |
| `src/vegetation/` | Plant geometry and licensed tree loading, placement, wind and leaf lighting |
| `src/water/` | Shared wave mathematics, boat and wake |
| `src/tools/` | Diagnostics, geometry/provenance audits and raw telemetry |
| `assets/` | Pinned external-material hashes and source register |
| `bench/`, `tests/` | Capture protocol, offscreen diagnostics and meaningful tests |
| `docs/` | Specification, decisions, status and limitations |

## Sources and licenses

The detailed hero coupe derives from **Car Concept**, converted by **Eric Chadwick**, ©2024 **Darmstadt Graphics Group GmbH**, under **CC BY 4.0** (original CC0 model by UnityFan). Trademark-bearing maps are omitted; BIOTA adds unbranded details, vehicle motion and its mannequin/cameras. Full [attribution and changes](public/assets/vehicles/carconcept/ATTRIBUTION.md) are also linked from the application.

Four detailed coastal trees use **Island Tree 02** by **Rob Tuytel** and **Rico Cilliers**, distributed by Poly Haven under **CC0**. The repository includes a reproducibly reduced 95,000-triangle mesh, its maps, source checksums and [attribution](public/assets/vegetation/island_tree_02/ATTRIBUTION.md). This is a static reduced asset; runtime LOD switching is not implemented.

Other environment models, placement logic, markings, signs, supporting sedan designs and procedural maps are original project work. Ground and asphalt maps come from Poly Haven under CC0. Three.js is MIT. See [ASSET_LICENSES](docs/ASSET_LICENSES.md) and [REFERENCES](docs/REFERENCES.md). No Rockstar models, textures, code or extracted files are used.

The user-supplied screenshot PDF is an evaluation reference, separate from the renderer's runtime assets. The embedded reference PNGs are not distributed with this public source tree.
