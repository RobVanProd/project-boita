import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { installPipelineIdentities } from "./cache-identity.mjs";
import { installTerrainPrewarm } from "./terrain-prewarm.mjs";

async function collect({
  suffix = "1",
  vertexSource = "abc",
  binding = 1,
  constant = 4,
  topology = "triangle-list",
  entryPoint = "main",
  reverse = false,
  capture = false,
  exportOrdinals,
} = {}) {
  let clock = 0;
  class GPUDevice {
    createShaderModule() {
      return {};
    }
    createBindGroupLayout() {
      return {};
    }
    createPipelineLayout() {
      return {};
    }
    createRenderPipeline() {
      return {};
    }
  }
  const window = {};
  class GPUTexture { createView() {return {};} }
  class GPURenderPassEncoder {
    setPipeline() {}
    draw() {} drawIndexed() {} drawIndirect() {} drawIndexedIndirect() {}
  }
  class GPUCommandEncoder { beginRenderPass() {return new GPURenderPassEncoder();} }
  vm.runInNewContext("(" + installPipelineIdentities.toString() + ")(prefix)", {
    prefix: capture ? "material-" : "",
    window,
    GPUDevice,
    GPUTexture, GPURenderPassEncoder, GPUCommandEncoder,
    structuredClone,
    performance: { now: () => ++clock },
    crypto: webcrypto,
    TextEncoder,
  });
  const d = new GPUDevice();
  const vertex = d.createShaderModule({
      code: vertexSource,
      label: "vertex" + suffix,
    }),
    fragment = d.createShaderModule({
      code: "xyz",
      label: "fragment" + suffix,
    });
  const entries = [
    { binding: 0, visibility: 1, buffer: { type: "uniform" } },
    { binding, visibility: 1, sampler: { type: "filtering" } },
  ];
  if (reverse) entries.reverse();
  const layout = d.createPipelineLayout({
    bindGroupLayouts: [d.createBindGroupLayout({ entries, label: suffix })],
  });
  const desc = {
    label: "material-" + suffix,
    layout,
    vertex: {
      module: vertex,
      entryPoint,
      constants: { factor: constant },
      buffers: [],
    },
    fragment: { module: fragment, targets: [{ format: "rgba8unorm" }] },
    primitive: { topology },
  };
  const targetPipeline = d.createRenderPipeline(desc);
  if (capture) {
    const texture = new GPUTexture();
    texture.label = "output";
    const pass = new GPUCommandEncoder().beginRenderPass({colorAttachments: [{view: texture.createView()}]});
    pass.setPipeline(targetPipeline);
    pass.drawIndexed();
    pass.setPipeline({});
    pass.draw();
  }
  desc.primitive.topology = "line-strip"; // original dictionary may be reused by caller
  const receipt = await window.__finishPipelineIdentities(0, 100, exportOrdinals);
  return capture || exportOrdinals ? receipt : receipt.pipelines[0];
}

test("source-only export selects exact matching-family ordinals without drawing extra geometry", async () => {
  const include=await collect({exportOrdinals:{prefix:"material-",indices:[0]}});
  const exclude=await collect({exportOrdinals:{prefix:"material-",indices:[1]}});
  assert.equal(include.recipes[0].descriptor,include.pipelines[0].descriptor);
  assert.equal(include.recipes[0].v.source,"abc");
  assert.equal(exclude.recipes.length,0);
  assert.equal(Object.keys(include.directDraws).length,0);
});

test("fingerprints ignore runtime labels, layout object identity and binding list order", async () => {
  const [a, b] = await Promise.all([
    collect(),
    collect({ suffix: "2", reverse: true }),
  ]);
  assert.equal(a.descriptor, b.descriptor);
  assert.equal(a.layout, b.layout);
  assert.match(a.vertex, /^[a-f0-9]{64}$/);
});

test("early terrain work retains exact WGSL, bindings, stage options and fixed state, including native failures", async () => {
  const capture = await collect({capture: true});
  const [recipe] = capture.recipes;
  assert.equal(recipe.descriptor, capture.pipelines[0].descriptor);
  assert.equal(capture.directDraws[recipe.descriptor]['["output"]'], 1);
  assert.equal(recipe.fixed.primitive.topology, "triangle-list");
  for (const failure of [false, true]) {
    const window = {}, ordinary = {}, calls = [];
    let clock = 0;
    const device = {
      createShaderModule: d => d,
      createBindGroupLayout: d => d,
      createPipelineLayout: d => d,
      createRenderPipeline() { return ordinary; },
      async createRenderPipelineAsync(d) {
        calls.push(d);
        if (failure) throw Error("injected validation failure");
        return {};
      },
    };
    class GPUAdapter { async requestDevice() { return device; } }
    vm.runInNewContext("(" + installTerrainPrewarm.toString() + ")(recipes)", {
      window, GPUAdapter, recipes: capture.recipes, performance: {now: () => ++clock},
    });
    assert.equal(await new GPUAdapter().requestDevice(), device);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(device.createRenderPipeline({label: recipe.label}), ordinary);
    const stats = await window.__terrainPrewarmReceipt();
    assert.equal(stats.completedBeforeDemand, !failure);
    assert.equal(Boolean(stats.rows[0].error), failure);
    assert.equal(calls.length, 1);
    const d = calls[0];
    assert.equal(d.vertex.module.code, "abc");
    assert.equal(d.fragment.module.code, "xyz");
    assert.equal(d.layout.bindGroupLayouts[0].entries[1].binding, 1);
    assert.equal(d.vertex.constants.factor, 4);
    assert.equal(d.fragment.targets[0].format, "rgba8unorm");
    assert.equal(d.primitive.topology, "triangle-list");
  }
});
test("delayed skin replay waits for the source-registered geometry yield", async () => {
  const capture = await collect({capture: true});
  let issues = 0, clock = 0;
  const window = {};
  const device = {
    createRenderPipeline() {return {};},
    createBindGroupLayout: d => d, createPipelineLayout: d => d, createShaderModule: d => d,
    async createRenderPipelineAsync(d) {assert.match(d.label, /^bench-skin-/); issues++; return {};},
  };
  class GPUAdapter {async requestDevice() {return device;}}
  vm.runInNewContext("(" + installTerrainPrewarm.toString() + ")(recipes, true)", {
    window, GPUAdapter, recipes: capture.recipes, performance: {now: () => ++clock},
  });
  await new GPUAdapter().requestDevice();
  assert.equal(issues, 0);
  await assert.rejects(window.__terrainPrewarmReceipt(), /boundary/);
  window.__startSkinPrewarm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(issues, 1);
  assert.throws(window.__startSkinPrewarm, /Duplicate/);
});
test("fingerprints retain same-length source edits, binding layout, specialization, entry point and fixed state", async () => {
  const a = await collect();
  for (const [args, key] of [
    [{ vertexSource: "abd" }, "vertex"],
    [{ binding: 7 }, "layout"],
    [{ constant: 5 }, "stageOptions"],
    [{ entryPoint: "other" }, "stageOptions"],
    [{ topology: "line-list" }, "fixedFunction"],
  ]) {
    const b = await collect(args);
    assert.notEqual(a[key], b[key]);
    assert.notEqual(a.descriptor, b.descriptor);
  }
});
