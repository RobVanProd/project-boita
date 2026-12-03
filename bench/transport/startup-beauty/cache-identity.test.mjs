import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { installPipelineIdentities } from "./cache-identity.mjs";

async function collect({
  suffix = "1",
  vertexSource = "abc",
  binding = 1,
  constant = 4,
  topology = "triangle-list",
  entryPoint = "main",
  reverse = false,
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
  vm.runInNewContext("(" + installPipelineIdentities.toString() + ")()", {
    window,
    GPUDevice,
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
  d.createRenderPipeline(desc);
  desc.primitive.topology = "line-strip"; // original dictionary may be reused by caller
  return (await window.__finishPipelineIdentities(0, 100)).pipelines[0];
}

test("fingerprints ignore runtime labels, layout object identity and binding list order", async () => {
  const [a, b] = await Promise.all([
    collect(),
    collect({ suffix: "2", reverse: true }),
  ]);
  assert.equal(a.descriptor, b.descriptor);
  assert.equal(a.layout, b.layout);
  assert.match(a.vertex, /^[a-f0-9]{64}$/);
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
