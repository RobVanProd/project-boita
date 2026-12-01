# Implementation references

Primary source checks performed during the implementation on1December2026. Public documentation can change; pinned package source remains authoritative.

- Three.js WebGPURenderer and fallback behavior: https://threejs.org/docs/pages/WebGPURenderer.html . The code checks `renderer.backend.isWebGPUBackend` after initialization and owns the requested device.
- Pinned Three.js source: https://github.com/mrdoob/three.js/tree/r181 . Locally inspect `src/nodes/accessors/Position.js`, `VelocityNode.js`, `InstanceNode.js`, `examples/jsm/objects/SkyMesh.js`, `examples/jsm/csm/CSMShadowNode.js` and the TSL display nodes before altering contracts.
- Sky entry point: https://threejs.org/examples/webgpu_sky.html . The pinned r181 SkyMesh uses the Preetham analytic model; later online versions may differ.
- Screen GI: https://threejs.org/docs/pages/SSGINode.html and the pinned implementation. Screen GI has offscreen and temporal limitations and supplements baseline environment lighting.
- Temporal resolve: https://threejs.org/docs/pages/TRAANode.html . MSAA is disabled on the full-quality temporal scene pass.
- Dawn Node official npm wrapper: https://github.com/dawn-gpu/node-webgpu . Native render-to-texture/readback is supported; browser HTML/canvas integration is not supplied by this package.
- Dawn Node and software Vulkan guidance: https://dawn.googlesource.com/dawn/+/refs/heads/main/src/dawn/node/README.md . Native software renders remain diagnostic, never hardware-performance evidence.
- Poly Haven asset licensing: https://polyhaven.com/license . Material-specific URLs and hashes are in `assets/materials.json`.

The broader research register remains in `docs/BIOTA_AGENT_SPEC.md`. Octahedral impostors, GPU-driven visibility and spectral ocean repositories listed there have not been adopted by this implementation. Their presence in the brief must not be reported as implemented capability.
