/** Install before navigation. GPU timestamps use the same query mechanism as world-timestamps.mjs,
 * but the draw starts in a Promise continuation, outside the requestAnimationFrame used by tours. */
export function installBeautyProbe() {
  const deviceProto = GPUDevice.prototype;
  const queueProto = GPUQueue.prototype;
  const encoderProto = GPUCommandEncoder.prototype;
  const viewInfo = new WeakMap();
  const textureInfo = new WeakMap();
  const pipelineInfo = new WeakMap();
  const encoderPasses = new WeakMap();
  const commandPasses = new WeakMap();
  const passRecords = new WeakMap();
  const shaderInfo = new WeakMap();
  const originals = [];
  const stages = [],
    calls = [],
    passes = [],
    fences = [],
    submissions = [],
    pools = [],
    messages = [];
  const capacity = 256;
  let device,
    active = false,
    collecting = false,
    armAt,
    disarmAt;
  const now = () => performance.now();
  function patch(proto, method, factory) {
    if (typeof proto[method] !== "function") return;
    const original = proto[method];
    proto[method] = factory(original);
    originals.push(() => {
      proto[method] = original;
    });
  }
  function sized(s) {
    return Array.isArray(s) || ArrayBuffer.isView(s)
      ? [s[0], s[1] ?? 1, s[2] ?? 1]
      : [s.width, s.height ?? 1, s.depthOrArrayLayers ?? 1];
  }
  function textureDesc(d) {
    return {
      label: d.label ?? "",
      format: d.format,
      size: sized(d.size),
      dimension: d.dimension ?? "2d",
      mips: d.mipLevelCount ?? 1,
      samples: d.sampleCount ?? 1,
      usage: d.usage,
    };
  }
  function textureView(view) {
    return viewInfo.get(view) ?? null;
  }
  function extent(format, size) {
    const bpp = {
      r8unorm: 1,
      r8uint: 1,
      r8sint: 1,
      r8snorm: 1,
      rg8unorm: 2,
      rg8snorm: 2,
      rg8uint: 2,
      rg8sint: 2,
      r16float: 2,
      r16uint: 2,
      r16sint: 2,
      r16unorm: 2,
      r16snorm: 2,
      rg16float: 4,
      rg16uint: 4,
      rg16sint: 4,
      rg16unorm: 4,
      rg16snorm: 4,
      r32float: 4,
      r32uint: 4,
      r32sint: 4,
      rgba8unorm: 4,
      rgba8snorm: 4,
      rgba8uint: 4,
      rgba8sint: 4,
      bgra8unorm: 4,
      rgb10a2unorm: 4,
      rg11b10ufloat: 4,
      rgb9e5ufloat: 4,
      rg32float: 8,
      rg32uint: 8,
      rg32sint: 8,
      rgba16float: 8,
      rgba16uint: 8,
      rgba16sint: 8,
      rgba16unorm: 8,
      rgba16snorm: 8,
      rgba32float: 16,
      rgba32uint: 16,
      rgba32sint: 16,
      depth16unorm: 2,
      depth32float: 4,
      stencil8: 1,
    };
    const f = (format ?? "").replace(/-srgb$/, "");
    const [w, h, d] = size;
    if (f.startsWith("bc"))
      return (
        Math.ceil(w / 4) * Math.ceil(h / 4) * d * (/^bc[14]-/.test(f) ? 8 : 16)
      );
    return bpp[f] === undefined ? null : w * h * d * bpp[f];
  }
  function allocTextureBytes(d) {
    let sum = 0;
    const size = [...d.size];
    for (let i = 0; i < d.mips; i++) {
      const bytes = extent(d.format, size);
      if (bytes === null) return null;
      sum += bytes * d.samples;
      for (let a = 0; a < 3; a++)
        if (
          (a < 2 && d.dimension !== "1d") ||
          a === 0 ||
          (a === 2 && d.dimension === "3d")
        )
          size[a] = Math.max(1, Math.floor(size[a] / 2));
    }
    return sum;
  }
  patch(
    GPUAdapter.prototype,
    "requestDevice",
    (orig) =>
      async function (desc = {}) {
        if (!this.features.has("timestamp-query"))
          throw Error("Native timestamp-query support required");
        if (device)
          throw Error("More than one device requested by the ordinary app");
        device = await orig.call(this, {
          ...desc,
          requiredFeatures: [
            ...new Set([...(desc.requiredFeatures ?? []), "timestamp-query"]),
          ],
        });
        return device;
      },
  );
  patch(
    GPUTexture.prototype,
    "createView",
    (orig) =>
      function (desc = {}) {
        const v = orig.call(this, desc);
        const parent = textureInfo.get(this) ?? {
          label: this.label ?? "",
          format: this.format,
          size: [this.width, this.height, this.depthOrArrayLayers],
        };
        viewInfo.set(v, {
          texture: parent.label,
          format: desc.format ?? parent.format,
          size: parent.size,
          mip: desc.baseMipLevel ?? 0,
          view: desc.label ?? "",
        });
        return v;
      },
  );
  function trackCall(proto, method, after) {
    patch(
      proto,
      method,
      (orig) =>
        function (...args) {
          const t = active ? now() : null;
          const result = orig.apply(this, args);
          const end = t === null ? null : now();
          const data = after?.(args, result, t !== null);
          if (t !== null) calls.push({ method, t, end, ...data });
          return result;
        },
    );
  }
  trackCall(deviceProto, "createTexture", ([d], obj, measured) => {
    const desc = textureDesc(d);
    textureInfo.set(obj, desc);
    return measured ? { ...desc, bytes: allocTextureBytes(desc) } : undefined;
  });
  trackCall(deviceProto, "createBuffer", ([d], _, measured) =>
    measured
      ? {
          label: d.label ?? "",
          bytes: d.size,
          usage: d.usage,
          mapped: !!d.mappedAtCreation,
        }
      : undefined,
  );
  trackCall(deviceProto, "createShaderModule", ([d], obj, measured) => {
    const info = { label: d.label ?? "", sourceCodeUnits: d.code.length };
    shaderInfo.set(obj, info);
    return measured ? info : undefined;
  });
  for (const method of [
    "createRenderPipeline",
    "createRenderPipelineAsync",
    "createComputePipeline",
    "createComputePipelineAsync",
  ]) {
    patch(
      deviceProto,
      method,
      (orig) =>
        function (d) {
          const t = active ? now() : null,
            result = orig.call(this, d),
            end = t === null ? null : now();
          const info = {
            label: d.label ?? "",
            vertex:
              shaderInfo.get(d.vertex?.module)?.label ??
              d.vertex?.module?.label ??
              "",
            fragment:
              shaderInfo.get(d.fragment?.module)?.label ??
              d.fragment?.module?.label ??
              "",
            compute:
              shaderInfo.get(d.compute?.module)?.label ??
              d.compute?.module?.label ??
              "",
          };
          const ev = { method, t, end, ...info };
          if (t !== null) calls.push(ev);
          if (method.endsWith("Async"))
            result.then(
              (p) => {
                pipelineInfo.set(p, info);
                ev.resolved = now();
              },
              (e) => {
                ev.rejected = String(e);
              },
            );
          else pipelineInfo.set(result, info);
          return result;
        },
    );
  }
  for (const method of [
    "createBindGroup",
    "createBindGroupLayout",
    "createPipelineLayout",
    "createSampler",
    "createCommandEncoder",
  ])
    trackCall(deviceProto, method, ([d], _, measured) =>
      measured ? { label: d?.label ?? "" } : undefined,
    );
  trackCall(
    queueProto,
    "writeBuffer",
    ([buffer, , data, dataOffset = 0, size], _, measured) => {
      if (!measured) return;
      const element = data.BYTES_PER_ELEMENT ?? 1;
      return {
        label: buffer.label ?? "",
        bytes:
          size === undefined
            ? data.byteLength - dataOffset * element
            : size * element,
      };
    },
  );
  trackCall(
    queueProto,
    "writeTexture",
    ([to, data, layout, s], _, measured) => {
      if (!measured) return;
      const desc = textureInfo.get(to.texture),
        size = sized(s);
      return {
        label: desc?.label ?? "",
        format: desc?.format,
        size,
        bytes: extent(desc?.format, size),
        dataViewBytes: data.byteLength,
        layout,
      };
    },
  );
  trackCall(
    queueProto,
    "copyExternalImageToTexture",
    ([, to, s], _, measured) => {
      if (!measured) return;
      const d = textureInfo.get(to.texture),
        size = sized(s);
      return {
        label: d?.label ?? "",
        format: d?.format,
        size,
        bytes: extent(d?.format, size),
      };
    },
  );
  for (const method of [
    "copyTextureToTexture",
    "copyBufferToTexture",
    "copyTextureToBuffer",
    "copyBufferToBuffer",
    "clearBuffer",
  ]) {
    trackCall(encoderProto, method, (args, _, measured) => {
      if (!measured) return;
      if (method === "clearBuffer")
        return { bytes: args[2] ?? args[0].size - (args[1] ?? 0) };
      if (method === "copyBufferToBuffer") return { bytes: args[4] };
      const size = sized(args[2]),
        d = textureInfo.get((args[0].texture ? args[0] : args[1]).texture);
      return {
        label: d?.label ?? "",
        format: d?.format,
        size,
        bytes: extent(d?.format, size),
      };
    });
  }
  function addPass(method, kind) {
    patch(
      encoderProto,
      method,
      (orig) =>
        function (desc = {}) {
          if (!active) return orig.call(this, desc);
          if (desc.timestampWrites)
            throw Error(
              "The ordinary timing trace must own its timestamp pair",
            );
          const i = passes.length,
            index = i % capacity;
          if (!index)
            pools.push(
              device.createQuerySet({
                type: "timestamp",
                count: capacity * 2,
                label: "BIOTA first beauty diagnostic",
              }),
            );
          const t = now();
          const pass = orig.call(this, {
            ...desc,
            timestampWrites: {
              querySet: pools.at(-1),
              beginningOfPassWriteIndex: index * 2,
              endOfPassWriteIndex: index * 2 + 1,
            },
          });
          const rec = {
            id: i,
            kind,
            t,
            label: desc.label ?? "",
            encoder: this.label ?? "",
            colors: Array.from(desc.colorAttachments ?? [], (a) =>
              a ? textureView(a.view) : null,
            ),
            depth: textureView(desc.depthStencilAttachment?.view),
            pipelines: {},
            draws: 0,
            bundles: 0,
            dispatches: 0,
            submission: null,
          };
          passes.push(rec);
          passRecords.set(pass, rec);
          let enc = encoderPasses.get(this);
          if (!enc) {
            enc = [];
            encoderPasses.set(this, enc);
          }
          enc.push(i);
          return pass;
        },
    );
  }
  addPass("beginRenderPass", "render");
  addPass("beginComputePass", "compute");
  for (const proto of [
    GPURenderPassEncoder.prototype,
    GPUComputePassEncoder.prototype,
  ]) {
    patch(
      proto,
      "setPipeline",
      (orig) =>
        function (p) {
          const r = passRecords.get(this);
          if (r) {
            const d = pipelineInfo.get(p);
            const k =
              d?.vertex || d?.compute || d?.label || p.label || "(unlabelled)";
            r.pipelines[k] = (r.pipelines[k] ?? 0) + 1;
          }
          return orig.call(this, p);
        },
    );
    for (const [method, key] of [
      ["draw", "draws"],
      ["drawIndexed", "draws"],
      ["drawIndirect", "draws"],
      ["drawIndexedIndirect", "draws"],
      ["dispatchWorkgroups", "dispatches"],
      ["dispatchWorkgroupsIndirect", "dispatches"],
    ]) {
      patch(
        proto,
        method,
        (orig) =>
          function (...args) {
            const r = passRecords.get(this);
            if (r) r[key]++;
            return orig.apply(this, args);
          },
      );
    }
    patch(
      proto,
      "executeBundles",
      (orig) =>
        function (bundleList) {
          const r = passRecords.get(this);
          if (!r) return orig.call(this, bundleList);
          const bs = Array.from(bundleList);
          r.bundles += bs.length;
          return orig.call(this, bs);
        },
    );
    patch(
      proto,
      "end",
      (orig) =>
        function () {
          const ret = orig.call(this),
            r = passRecords.get(this);
          if (r) r.encodedEnd = now();
          return ret;
        },
    );
  }
  patch(
    encoderProto,
    "finish",
    (orig) =>
      function (...args) {
        const cmd = orig.apply(this, args);
        const ids = encoderPasses.get(this);
        if (ids) commandPasses.set(cmd, ids);
        return cmd;
      },
  );
  patch(
    queueProto,
    "submit",
    (orig) =>
      function (list) {
        if (!active) return orig.call(this, list);
        const cmds = Array.from(list),
          ids = cmds.flatMap((c) => commandPasses.get(c) ?? []),
          t = now();
        const result = orig.call(this, cmds),
          end = now();
        const index = submissions.length;
        for (const id of ids) passes[id].submission = index;
        submissions.push({
          index,
          t,
          end,
          commandLabels: cmds.map((c) => c.label ?? ""),
          passIds: ids,
        });
        calls.push({ method: "submit", t, end, commandCount: cmds.length });
        return result;
      },
  );
  patch(
    queueProto,
    "onSubmittedWorkDone",
    (orig) =>
      function () {
        if (collecting) return orig.call(this);
        const index = fences.length,
          start = now();
        if (index === 1) {
          active = false;
          disarmAt = start;
        }
        const promise = orig.call(this),
          row = { index, start, end: null };
        fences.push(row);
        promise.then(
          () => {
            row.end = now();
            if (index === 0) {
              armAt = row.end;
              active = true;
            }
          },
          (e) => {
            messages.push(String(e));
          },
        );
        return promise;
      },
  );
  const observer = new MutationObserver(() => {
    const label = document.getElementById("loading-status")?.textContent;
    if (label && stages.at(-1)?.label !== label)
      stages.push({ t: now(), label });
    if (window.__BIOTA__?.ready && document.getElementById("loading")?.hidden) {
      window.__beautyProbe.ready = now();
      observer.disconnect();
    }
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden"],
  });
  window.__beautyProbe = {
    ready: null,
    async finish() {
      if (
        active ||
        fences.length !== 3 ||
        !passes.length ||
        messages.length ||
        collecting
      )
        throw Error(
          "Unexpected opening/fence protocol " +
            JSON.stringify({ active, fences, passes: passes.length, messages }),
        );
      collecting = true;
      try {
        for (let pi = 0; pi < pools.length; pi++) {
          const count = Math.min(capacity, passes.length - pi * capacity),
            bytes = 16 * count;
          const resolved = device.createBuffer({
            size: bytes,
            usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
          });
          const read = device.createBuffer({
            size: bytes,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          });
          try {
            const enc = device.createCommandEncoder();
            enc.resolveQuerySet(pools[pi], 0, 2 * count, resolved, 0);
            enc.copyBufferToBuffer(resolved, 0, read, 0, bytes);
            device.queue.submit([enc.finish()]);
            await read.mapAsync(GPUMapMode.READ);
            const raw = new BigUint64Array(read.getMappedRange());
            for (let i = 0; i < count; i++) {
              const row = passes[pi * capacity + i],
                a = raw[2 * i],
                b = raw[2 * i + 1];
              if (row.submission === null || a === 0n || b < a)
                throw Error(
                  "Unsubmitted or invalid GPU timing for pass " + row.id,
                );
              row.gpuStartNs = a.toString();
              row.gpuEndNs = b.toString();
            }
            read.unmap();
          } finally {
            read.destroy();
            resolved.destroy();
          }
        }
        const entries = (name) =>
          performance
            .getEntriesByName(name)
            .map((e) => ({
              start: e.startTime,
              end: e.startTime + e.duration,
              detail: e.detail,
            }));
        return {
          ready: this.ready,
          stages,
          fences,
          armAt,
          disarmAt,
          calls,
          passes,
          submissions,
          firstDraw: entries("biota-first-draw"),
          windshield: entries("biota-windshield-preparation"),
          settled: entries("biota-settled-draw"),
        };
      } finally {
        pools.forEach((p) => p.destroy());
        for (const restore of originals.reverse()) restore();
      }
    },
  };
}
