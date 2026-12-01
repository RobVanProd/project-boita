# Project BIOTA

Read `docs/BIOTA_AGENT_SPEC.md`. The owner wants a compact original real-time coastal renderer with the supplied reference's graphical quality. Fidelity and behavior in motion take priority over map size.

## Engineering contract
- TypeScript, Vite, pinned Three.js WebGPURenderer and TSL; one unit is one metre, Y up.
- Never import extracted Rockstar code or assets. Record source and license for every external asset.
- Keep the shared layout in `src/world/layout.ts` and interfaces in `src/core/types.ts` coherent across world systems.
- Never claim GPU performance from software rendering or parity from agent self-review. Export actual backend/adapter and mark unmeasured gates blocked.
- `npm run build`, `npm test`, and the documented bench commands must be real.
- Keep deterministic seeds, environmental phase across camera cuts, and honest failure evidence.
- Do not use the owner's Linux workstation; it is reserved for another renderer project.

## Concurrent ownership
Integration owner: renderer, atmosphere, material library, UI, main entry and dependencies.
World agent: `src/world/settlement.ts`, `src/world/vehicles.ts`, related world-only files.
Nature agent: `src/vegetation/`, `src/water/`, related nature-only files.
Validation agent: `tests/`, `bench/`, `src/tools/`, `docs/VALIDATION.md`.
Do not commit, push, install dependencies, or change another owner's files without coordination.
