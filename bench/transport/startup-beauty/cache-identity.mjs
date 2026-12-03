import { createHash } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

/** Capture the WebGPU dictionaries at call time. Hash WGSL and descriptors after readiness. */
export function installPipelineIdentities(recipeLabel = "") {
  const device = GPUDevice.prototype;
  const originals = new Map(),
    modules = new WeakMap(),
    bindLayouts = new WeakMap(),
    layouts = new WeakMap();
  const shaders = [],
    pipelines = [];
  const selected = new WeakMap(), issuedDraws = [], restore = [];
  if (recipeLabel && typeof GPURenderPassEncoder !== "undefined") {
    const views = new WeakMap(), attachments = new WeakMap(), active = new WeakMap();
    const wrap = (proto, name, f) => {
      const original = proto[name];
      proto[name] = function (...args) {
        const result = original.apply(this, args);
        f(this, args, result);
        return result;
      };
      restore.push(() => {proto[name] = original;});
    };
    wrap(GPUTexture.prototype, "createView", (texture, _, view) => views.set(view, texture.label));
    wrap(GPUCommandEncoder.prototype, "beginRenderPass", (_, [d], pass) => {
      attachments.set(pass, Array.from(d.colorAttachments, a => a ? views.get(a.view) ?? "unknown" : null));
    });
    wrap(GPURenderPassEncoder.prototype, "setPipeline", (pass, [p]) => active.set(pass, selected.get(p)));
    for (const method of ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"])
      wrap(GPURenderPassEncoder.prototype, method, pass => {
        const pipeline = active.get(pass);
        if (pipeline) issuedDraws.push({t: performance.now(), pipeline, targets: attachments.get(pass)});
      });
  }
  const clone = structuredClone;
  const hook = (name, finish) => {
    const native = device[name];
    if (typeof native !== "function") return;
    originals.set(name, native);
    device[name] = function (d) {
      const result = native.call(this, d);
      finish(d, result, performance.now());
      return result;
    };
  };
  const ordered = (value) => {
    if (Array.isArray(value)) return value.map(ordered);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .filter((k) => value[k] !== undefined)
          .map((k) => [k, ordered(value[k])]),
      );
    return value;
  };
  const state = (d) => {
    const { label, vertex, fragment, layout, ...fixed } = d;
    const stage = (s) => {
      if (!s) return null;
      const { module, ...options } = s;
      return { source: modules.get(module), options: clone(options) };
    };
    return {
      label: label ?? "",
      fixed: clone(fixed),
      v: stage(vertex),
      f: stage(fragment),
      layout: typeof layout === "string" ? layout : layouts.get(layout),
    };
  };
  hook("createShaderModule", (d, module, t) => {
    if (d.compilationHints?.length)
      throw Error("Capture does not support explicit shader compilation hints");
    modules.set(module, d.code);
    shaders.push({ t, code: d.code });
  });
  hook("createBindGroupLayout", (d, obj) => {
    const { label, ...rest } = d;
    const v = clone(rest);
    v.entries.sort((a, b) => a.binding - b.binding);
    bindLayouts.set(obj, v);
  });
  hook("createPipelineLayout", (d, obj) => {
    const { label, bindGroupLayouts, ...rest } = d;
    layouts.set(obj, {
      ...clone(rest),
      bindGroupLayouts: Array.from(bindGroupLayouts, (g) =>
        g === null ? null : bindLayouts.get(g),
      ),
    });
  });
  for (const opname of ["createRenderPipeline", "createRenderPipelineAsync"])
    hook(opname, (d, result, t) => {
      const row = { t, state: state(d), opname };
      pipelines.push(row);
      if (recipeLabel && opname === "createRenderPipeline" && d.label?.startsWith(recipeLabel))
        selected.set(result, row);
    });
  window.__finishPipelineIdentities = async function (lo, hi, selectedOrdinals) {
    for (const [name, native] of originals) device[name] = native;
    for (const undo of restore) undo();
    const inside = (e) => e.t >= lo && e.t <= hi;
    const sourceHashes = new Map(),
      layoutsSeen = new Map(),
      encoder = new TextEncoder();
    const digest = async (text) =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", encoder.encode(text)),
        ),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
    const hashSource = async (code) => {
      if (typeof code !== "string") throw Error("Unobserved WGSL module");
      if (!sourceHashes.has(code)) sourceHashes.set(code, await digest(code));
      return sourceHashes.get(code);
    };
    const hashObject = (v) => digest(JSON.stringify(ordered(v)));
    const shaderCounts = {};
    for (const { code } of shaders.filter(inside)) {
      const h = await hashSource(code);
      shaderCounts[h] = (shaderCounts[h] ?? 0) + 1;
    }
    const out = [];
    const recipes = [];
    const directDraws = {};
    let ordinal=0;
    for (const row of pipelines.filter(inside)) {
      const { label, layout, v, f, fixed } = row.state;
      if (layout === undefined || layout?.bindGroupLayouts?.includes(undefined))
        throw Error("Unobserved explicit pipeline or bind group layout");
      if (!layoutsSeen.has(layout))
        layoutsSeen.set(layout, await hashObject(layout));
      const layoutHash = layoutsSeen.get(layout),
        vertex = await hashSource(v.source),
        fragment = f ? await hashSource(f.source) : null;
      const stageOptions = await hashObject({
        vertex: v.options,
        fragment: f?.options ?? null,
      });
      const fixedHash = await hashObject(fixed);
      const descriptor = await hashObject({
        layoutHash,
        vertex,
        fragment,
        stageOptions,
        fixedHash,
      });
      const exportByOrdinal=selectedOrdinals && label.startsWith(selectedOrdinals.prefix) &&
        selectedOrdinals.indices.includes(ordinal++);
      if ((exportByOrdinal || (recipeLabel && label.startsWith(recipeLabel))) &&
          !recipes.some(recipe => recipe.descriptor === descriptor))
        recipes.push({descriptor, label, layout, v, f, fixed});
      if (recipeLabel && label.startsWith(recipeLabel))
        for (const draw of issuedDraws.filter(draw => inside(draw) && draw.pipeline === row)) {
          const targets = JSON.stringify(draw.targets);
          directDraws[descriptor] ??= {};
          directDraws[descriptor][targets] = (directDraws[descriptor][targets] ?? 0) + 1;
        }
      out.push({
        label,
        descriptor,
        vertex,
        fragment,
        layout: layoutHash,
        stageOptions,
        fixedFunction: fixedHash,
        method: row.opname,
      });
    }
    return {
      ...(recipeLabel || selectedOrdinals ? {recipes, directDraws} : {}),
      shaderCounts,
      pipelines: out,
      exactWGSLHashes: sourceHashes.size,
      encoding:
        "SHA-256. Exact WGSL UTF-8. Explicit layout binding arrays sorted by binding; dictionary keys sorted; pipeline labels omitted.",
    };
  };
}

export async function snapshotGpuCache(profile) {
  const directories = [
    "Default/DawnWebGPUCache",
    "GPUPersistentCache/DawnWebGPUCache",
    "Default/DawnGraphiteCache",
    "Default/GPUCache",
    "ShaderCache",
  ];
  const result = {};
  for (const dir of directories) {
    const root = path.join(profile, dir),
      files = [];
    async function visit(sub) {
      const entries = await readdir(path.join(root, sub), {
        withFileTypes: true,
      });
      for (const e of entries) {
        const rel = path.join(sub, e.name);
        if (e.isDirectory()) await visit(rel);
        if (e.isFile()) {
          const st = await stat(path.join(root, rel));
          files.push([
            rel.split(path.sep).join("/"),
            st.size,
            Math.trunc(st.mtimeMs),
          ]);
        }
      }
    }
    try {
      await visit("");
    } catch (e) {
      if (e.code === "ENOENT") {
        result[dir] = { exists: false };
        continue;
      }
      throw e;
    }
    files.sort((a, b) => a[0].localeCompare(b[0]));
    result[dir] = {
      exists: true,
      files: files.length,
      bytes: files.reduce((n, r) => n + r[1], 0),
      metadataDigest: createHash("sha256")
        .update(JSON.stringify(files))
        .digest("hex"),
    };
  }
  return result;
}
