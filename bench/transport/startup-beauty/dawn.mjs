import { open } from "node:fs/promises";

/** Independent native Chromium tracing. Normal page startup receives no timestamp queries. */
export async function startDawnCapture(cdp) {
  const { categories } = await cdp.send("Tracing.getCategories");
  // Chrome may only advertise a category after its producer first emits. The raw events prove support.
  const required = [
    "blink.user_timing",
    "gpu",
    "gpu.dawn",
    "gpu.dawn.recording",
    "gpu.dawn.validation",
    "disabled-by-default-gpu.dawn",
    "disabled-by-default-gpu.dawn.recording",
    "disabled-by-default-gpu.dawn.validation",
  ];
  const includedCategories = [
    ...new Set([
      ...required,
      ...categories.filter(
        (c) => c.includes("gpu.dawn") && !c.includes("gpu_work"),
      ),
    ]),
  ];
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    streamFormat: "json",
    streamCompression: "gzip",
    traceConfig: {
      recordMode: "recordAsMuchAsPossible",
      includedCategories,
      excludedCategories: ["*"],
    },
  });
  return {
    requested: includedCategories,
    advertised: includedCategories.filter((c) => categories.includes(c)),
  };
}

export async function saveDawnCapture(cdp, name) {
  const completed = new Promise((resolve) =>
    cdp.once("Tracing.tracingComplete", resolve),
  );
  await cdp.send("Tracing.end");
  const result = await completed;
  if (!result.stream || result.dataLossOccurred)
    throw Error("Native trace lost events or its stream");
  const output = await open(name, "wx");
  try {
    for (;;) {
      const item = await cdp.send("IO.read", {
        handle: result.stream,
        size: 1048576,
      });
      if (item.data)
        await output.writeFile(
          Buffer.from(item.data, item.base64Encoded ? "base64" : "utf8"),
        );
      if (item.eof) break;
    }
  } finally {
    await output.close();
    await cdp.send("IO.close", { handle: result.stream });
  }
}

export function installDawnMarkers() {
  const first = performance.mark("biota-dawn-nav").startTime;
  const fences = [];
  const nativeFence = GPUQueue.prototype.onSubmittedWorkDone;
  GPUQueue.prototype.onSubmittedWorkDone = function (...args) {
    const index = fences.length;
    const row = {
      start: performance.mark("biota-dawn-fence-" + index).startTime,
      end: null,
    };
    fences.push(row);
    const promise = nativeFence.apply(this, args);
    promise.then(
      () => {
        row.end = performance.mark("biota-dawn-complete-" + index).startTime;
      },
      () => {},
    );
    return promise;
  };
  // Retain existing source strings by reference only; group them after the settled draw.
  const shadowModules = [],
    shadowPipelines = [],
    byModule = new WeakMap();
  const device = GPUDevice.prototype,
    createShader = device.createShaderModule,
    createPipeline = device.createRenderPipeline;
  device.createShaderModule = function (d) {
    const module = createShader.call(this, d);
    byModule.set(module, d.code);
    if (d.label === "vertex_ShadowMaterial")
      shadowModules.push([performance.now(), d.code]);
    return module;
  };
  device.createRenderPipeline = function (d) {
    const p = createPipeline.call(this, d);
    if (
      d.vertex?.module.label === "vertex_ShadowMaterial" &&
      d.fragment?.module.label === "fragment_ShadowMaterial"
    )
      shadowPipelines.push([
        performance.now(),
        byModule.get(d.vertex.module),
        byModule.get(d.fragment.module),
      ]);
    return p;
  };
  window.__dawnEnd = () => {
    GPUQueue.prototype.onSubmittedWorkDone = nativeFence;
    device.createShaderModule = createShader;
    device.createRenderPipeline = createPipeline;
    const last = performance.mark("biota-dawn-end").startTime;
    const firstDraw = performance.getEntriesByName("biota-first-draw")[0];
    if (!firstDraw || fences.length !== 3 || !Number.isFinite(fences[1].end))
      throw Error("Unknown startup fence interval");
    const inside = ([t]) => t >= firstDraw.startTime && t <= fences[1].start;
    const sources = new Map();
    const id = (code) => {
      if (typeof code !== "string")
        throw Error("Shader module identity not observed");
      if (!sources.has(code)) sources.set(code, sources.size);
      return sources.get(code);
    };
    const tally = (values) => {
      const result = {};
      for (const v of values) result[v] = (result[v] ?? 0) + 1;
      return result;
    };
    const moduleGroups = tally(
      shadowModules.filter(inside).map(([, code]) => id(code)),
    );
    const stageGroups = tally(
      shadowPipelines.filter(inside).map(([, v, f]) => id(v) + "/" + id(f)),
    );
    return { first, last, fences, moduleGroups, stageGroups };
  };
}
