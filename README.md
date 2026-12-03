# BIOTA — Tidewater Reach

An original, interactive coastal rendering study in TypeScript, Three.js and WebGPU. Explore a **330 m coastal road**, a weathered service yard, a small working marina, coastal vegetation and shallow water, with a detailed licensed hero coupe. The owner's local build uses Epic's City Sample Vehicles for moving and parked traffic. Reproduction details are in [asset licenses](docs/ASSET_LICENSES.md).

The [combined coastal gallery](docs/COASTAL_COMBINED_GALLERY.md) opens all 48 native camera and weather captures and the ten longer-settled views from the release with the revised skipper, shoreline and vehicle lighting.

The [station lighting and reflection comparisons](docs/STATION_LIGHTING.md) cover the production foliage bake, nearby vehicle reflections and startup hitch.

The [station oak and production replay](docs/STATION_OAK.md) covers the current tree, surrounding verge, glass controls and frame timing.

The [ten-metre street comparisons](docs/STATION_ACCEPTANCE.md) show the new rooted verge, wet-ground diagnostics, three-angle windshield test, and a matched oak study in Blender Cycles.

The [earlier roadside study](docs/ROADSIDE_STUDY.md) shows matched BIOTA renders of the pickup, scanned foliage and verge, with results from the RX 7800 XT and a Blender Cycles control. The [engineering specification](docs/BIOTA_AGENT_SPEC.md) defines the visual target. Hardware acceptance and independent visual review remain open.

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

Production output is in `dist/`. The pinned photographic ground maps, sky panoramas, baked irradiance field and color-balanced beach derivative ship with the source. The scene loads them from its own asset directory. `scripts/fetch-assets.py` can restore those source assets and verifies the provider checksums before updating the SHA-256 register. The two turf layers share one roughness map to respect WebGPU's baseline sampler limit.

## Inspect the ten-metre roadside lab

Build the preview and the two optional lab entries from the repository root. Run the preview on the same computer as the browser.

```sh
npm run build
npm run build:lab
npm run build:lab -- --oak-optics
npm run preview -- --host 127.0.0.1
```

At the preview address printed by Vite, open `/lab/?labView=overview&weather=noon` for the frozen station. Select **Street** to retain nearby scenery or **Cutaway** to see the geometry exported for the offline comparison. Open `/lab-oak-optics/?oak=scans-backlit&labView=canopy&weather=overcast` for the photographed oak. Its foliage selector changes the leaf treatment at a fixed camera and wind phase.

A public checkout uses project-authored traffic and the bundled Car Concept hero coupe. The recorded Fab comparisons used locally incorporated vehicles. Their sources and import requirements are in the [asset register](docs/ASSET_LICENSES.md). See the [roadside results](docs/ROADSIDE_STUDY.md) for the rendered comparisons and the [transport guide](bench/transport/README.md) for native capture and Cycles reproduction.

## Explore

| Control | Action |
| --- | --- |
| Drag / scroll | Orbit the view / change distance |
| One-finger drag / pinch | Orbit / change distance on touch screens |
| W A S D or arrow keys | Move the free camera |
| Q / E; Shift | Descend / ascend; move faster |
| 1–7 | Coast, road, pedestrian, overhead, shallows, cabin, windshield |
| Space | Pause / resume environmental time |
| H | Hide / show the interface |
| Alt+D | Show renderer diagnostics |
| Environment | Weather, wind, exposure, quality, evidence export |
| Take the tour | Follow a continuous 60-second ground-to-water-to-aerial route |
| Camera icon | Save the actual scene framebuffer |
| Sound icon | Enable stereo shoreline field audio, wind and vehicle sounds |

The road and cabin presets follow the moving hero car. World phase persists across view changes. Traffic follows a closed, paved route with wheel rotation and steering tied to actual path distance and curvature. The boat samples the same gravity waves used by the visible sea; its wake remains in world space. A continuous submerged sandbank uses the same depth function for terrain and water absorption.

## Rendering

- Pinned **Three.js 0.181.2** with `three/webgpu`, TSL and a half-float post pipeline.
- Full quality: physically based materials, three blended sun-shadow cascades, calibrated photographic sky, sky PMREM, screened indirect light and temporal reprojection AA, restrained highlight bloom.
- Explicit inspection quality: the same authored scene with FXAA and no screen GI or temporal resolve. This setting cannot satisfy the full-quality performance gate.
- Explicit mobile preview: the same authored geometry, sky, materials and motion with FXAA, one 1024² sun-shadow cascade reaching 160 m, and no screen GI, temporal resolve or bloom. Compact touch screens select it on first load; the visible profile label and diagnostics record that choice. Explicit `quality=high` always wins. Changing profiles reloads the scene so shadows and post-processing agree.
- Photographic CC0 ground/asphalt materials, original deterministic surface maps, world-scale terrain layers, graded pads and curb/road geometry.
- Coastal vegetation with rooted wind deformation, instance-correct previous positions, coverage-adjusted leaf mipmaps and 64 m grass instance cells. A shared onshore wind field carries gusts across grass, shrubs, braced palms and trees. Four licensed scanned trees supplement the original plant geometry. Thin-leaf diffuse transmission is approximate, with documented coefficients.
- Multiscale analytic coastal water, physically based transmission, channel-dependent absorption, shoreline foam, buoyant boat motion and aging wake ribbons.

Six photographic weather states share their sky with the reflection probe and scene lighting. Dusk and night add low-light views, with moving headlights and roadside fixtures at night. A ray-marched cloud experiment produced visible banding and was rejected; its source and findings are preserved in [experiments](docs/experiments/README.md). The weather system also provides a spatial cloud-transmission field for the roadside lighting study. Volumetric clouds and continuously refreshed full-scene reflections remain open work. A local reflection probe captures the service yard's stationary surfaces and vegetation for vehicle glass and paint. Its contribution fades along the road. Water reflects visible hulls, piers and shores using screen-space depth and colour. The sky probe supplies reflection directions outside the view. A baked directional visibility and diffuse-bounce field supplies world-space indirect lighting. The local City Sample pickup can select finer paint and chrome geometry near the camera. The roadside lab exports its geometry, material channels, camera and lighting for matched Cycles diagnostics. Fleet-wide LODs, octahedral impostors and asset streaming remain open work.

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

The performance gate requires a clean source commit matching the served build, native 1920×1080 internal/output resolution, full quality, identified hardware WebGPU, ten seconds of warm-up and three runs of at least sixty seconds. The initial objective is p95 ≤33.3 ms and p99 ≤50 ms. The [roadside measurements](docs/ROADSIDE_STUDY.md) include one 60-second native run. Formal performance acceptance requires all three runs. Raw GPU timings and resident driver memory remain `null` where unavailable.

Useful URL settings: `?preset=V4&weather=noon&time=42&freeze=1&diagnostic=1&hideUI=1`. `quality=inspection` and `compat=1` explicitly select diagnostic alternatives; exported evidence records them.

For phones, use `?quality=mobile`; choose **Environment → Full quality** to compare the complete desktop pipeline. The view controls remain available in portrait, and **Hide controls** leaves an accessible **Show controls** button. Adapter classification is inside Environment diagnostics. The ordinary **Download diagnostics** action exports a compact device report, including recent timings and exact GPU errors; full benchmark evidence remains available through the documented runner. See [mobile repair notes](docs/MOBILE_REPAIR_2026-12-01.md) for the screenshot investigation and its limits.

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

The detailed hero coupe derives from **Car Concept**, converted by **Eric Chadwick**, ©2024 **Darmstadt Graphics Group GmbH**, under **CC BY 4.0** (original CC0 model by UnityFan). Trademark-bearing maps are omitted; BIOTA adds unbranded details, vehicle motion and a seated driver and camera rigs. Full [attribution and changes](public/assets/vehicles/carconcept/ATTRIBUTION.md) are also linked from the application.

Four detailed coastal trees use **Island Tree 02** by **Rob Tuytel** and **Rico Cilliers**, distributed by Poly Haven under **CC0**. The repository includes a reproducibly reduced 95,000-triangle mesh, its maps, source checksums and [attribution](public/assets/vegetation/island_tree_02/ATTRIBUTION.md). These tree instances share a single reduced mesh.

Other environment models, placement logic, markings, signs, supporting sedan designs and procedural maps are original project work. Ground and asphalt maps come from Poly Haven under CC0. Three.js is MIT. See [ASSET_LICENSES](docs/ASSET_LICENSES.md) and [REFERENCES](docs/REFERENCES.md). No Rockstar models, textures, code or extracted files are used.

The user-supplied screenshot PDF is an evaluation reference, separate from the renderer's runtime assets. The embedded reference PNGs are not distributed with this public source tree.
