/** Issue exact warmed WebGPU dictionaries on the application's own device.
 * Standalone for Playwright's init-script sandbox. Never substitutes for a real draw.
 */
export function installTerrainPrewarm(recipes, atWindshieldYield = false) {
  if (!Array.isArray(recipes) || recipes.length === 0 || recipes.length > 4)
    throw Error("Expected one to four recorded terrain variants");
  const originalRequest = GPUAdapter.prototype.requestDevice;
  let receipt, pending;
  GPUAdapter.prototype.requestDevice = function (...args) {
    return originalRequest.apply(this, args).then(device => {
      if (receipt) { receipt.deviceCount++; return device; }
      receipt = {start: null, firstOrdinaryRequest: null, deviceCount: 1, rows: []};
      const ordinary = device.createRenderPipeline.bind(device);
      device.createRenderPipeline = function (descriptor) {
        if (receipt.firstOrdinaryRequest === null && recipes.some(r => r.label === descriptor.label))
          receipt.firstOrdinaryRequest = performance.now();
        return ordinary(descriptor);
      };
      const modules = new Map();
      const stage = s => {
        if (!modules.has(s.source))
          modules.set(s.source, device.createShaderModule({code: s.source}));
        return {...s.options, module: modules.get(s.source)};
      };
      // One async request per unique descriptor. Failures stay visible to the study.
      const issue = () => {
        if (pending) throw Error("Duplicate replay");
        receipt.start = performance.now();
        pending = Promise.all(recipes.map(async recipe => {
          const row = {descriptor: recipe.descriptor, end: null, error: null};
          receipt.rows.push(row);
          try {
            const {bindGroupLayouts, ...rest} = recipe.layout;
            const layout = device.createPipelineLayout({...rest, bindGroupLayouts:
              bindGroupLayouts.map(g => g === null ? null : device.createBindGroupLayout(g))});
            const descriptor = {...recipe.fixed, label: (atWindshieldYield ? "bench-skin-" : "bench-terrain-") + recipe.descriptor,
              layout, vertex: stage(recipe.v)};
            if (recipe.f) descriptor.fragment = stage(recipe.f);
            const pipeline = await device.createRenderPipelineAsync(descriptor);
            // Keep objects alive until after the application has requested its own normal handles.
            held.push(pipeline);
          } catch (err) {
            row.error = String(err);
          } finally {
            row.end = performance.now();
          }
        }));
      };
      if (atWindshieldYield) window.__startSkinPrewarm = issue;
      else issue();
      return device;
    });
  };
  const held = [];
  window.__terrainPrewarmReceipt = async function () {
    if (!receipt || !pending) throw Error("No GPUDevice or requested replay boundary observed");
    await pending;
    return {...receipt, completedBeforeDemand: receipt.deviceCount === 1 && receipt.firstOrdinaryRequest !== null &&
      receipt.rows.every(row => !row.error && row.end <= receipt.firstOrdinaryRequest)};
  };
}
