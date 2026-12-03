import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { installDawnMarkers } from "./dawn.mjs";

test("Dawn probe preserves device calls, excludes earlier work and groups exact source after readiness", async () => {
  const window = {},
    landmarks = new Map(),
    stages = new Map();
  let clock = 0;
  class GPUQueue {
    onSubmittedWorkDone() {
      return Promise.resolve();
    }
  }
  class GPUDevice {
    createShaderModule(d) {
      return { label: d.label };
    }
    createRenderPipeline(d) {
      return { label: d.label };
    }
  }
  const nativeModule = GPUDevice.prototype.createShaderModule;
  const perf = {
    now: () => ++clock,
    mark(name) {
      const v = { startTime: ++clock };
      landmarks.set(name, v);
      return v;
    },
    getEntriesByName: (name) => stages.get(name),
  };
  vm.runInNewContext("(" + installDawnMarkers.toString() + ")()", {
    GPUDevice,
    GPUQueue,
    performance: perf,
    window,
  });
  const device = new GPUDevice(),
    q = new GPUQueue();
  await q.onSubmittedWorkDone();
  device.createShaderModule({
    label: "vertex_ShadowMaterial",
    code: "excluded",
  });
  const start = perf.now();
  const vs = (text) =>
    device.createShaderModule({ label: "vertex_ShadowMaterial", code: text });
  const fs = device.createShaderModule({
    label: "fragment_ShadowMaterial",
    code: "fragment",
  });
  for (const text of ["abc", "abc", "xyz"]) {
    const vertex = vs(text);
    device.createRenderPipeline({
      vertex: { module: vertex },
      fragment: { module: fs },
      label: "variant",
    });
  }
  await q.onSubmittedWorkDone();
  stages.set("biota-first-draw", [{ startTime: start }]);
  await q.onSubmittedWorkDone();
  const result = window.__dawnEnd();
  assert.deepEqual(Object.values(result.moduleGroups).sort(), [1, 2]);
  assert.deepEqual(Object.values(result.stageGroups).sort(), [1, 2]);
  assert.equal(landmarks.size, 8);
  assert.strictEqual(GPUDevice.prototype.createShaderModule, nativeModule);
  assert.ok(!JSON.stringify(result).includes("fragment"));
});
