import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { installBeautyProbe } from "./probe.mjs";
import { summarizeBeauty } from "./summary.mjs";

function fakePlatform() {
  let clock = 10;
  const stamp = () => ++clock;
  const entries = {};
  class Buffer {
    constructor(d) {
      Object.assign(this, d);
      this.data = new Uint8Array(d.size);
    }
    mapAsync() {
      return Promise.resolve();
    }
    getMappedRange() {
      return this.data.buffer;
    }
    unmap() {}
    destroy() {}
  }
  class GPUTexture {
    constructor(d) {
      Object.assign(this, d);
    }
    createView(d = {}) {
      return { label: d.label };
    }
  }
  class GPURenderPassEncoder {
    constructor(d) {
      this.d = d;
    }
    setPipeline() {}
    draw() {}
    end() {
      const q = this.d.timestampWrites;
      if (q) {
        const start =
          100000000n + BigInt(q.beginningOfPassWriteIndex) * 100000n;
        q.querySet.data[q.beginningOfPassWriteIndex] = start;
        q.querySet.data[q.endOfPassWriteIndex] = start + 50000n;
      }
    }
  }
  class GPUComputePassEncoder extends GPURenderPassEncoder {
    dispatchWorkgroups() {}
  }
  class GPUCommandEncoder {
    constructor(d) {
      this.label = d?.label;
      this.cmds = [];
    }
    beginRenderPass(d) {
      return new GPURenderPassEncoder(d);
    }
    beginComputePass(d) {
      return new GPUComputePassEncoder(d);
    }
    resolveQuerySet(q, start, count, b, offset) {
      this.cmds.push(() =>
        b.data.set(new Uint8Array(q.data.buffer, start * 8, count * 8), offset),
      );
    }
    copyBufferToBuffer(a, ao, b, bo, size) {
      this.cmds.push(() => b.data.set(a.data.slice(ao, ao + size), bo));
    }
    finish() {
      return { label: this.label, cmds: this.cmds };
    }
  }
  class GPUQueue {
    writeBuffer() {}
    writeTexture() {}
    submit(cmds) {
      for (const cmd of cmds) cmd.cmds.forEach((f) => f());
    }
    onSubmittedWorkDone() {
      return Promise.resolve();
    }
  }
  class GPUDevice {
    constructor() {
      this.queue = new GPUQueue();
    }
    createTexture(d) {
      return new GPUTexture(d);
    }
    createBuffer(d) {
      return new Buffer(d);
    }
    createShaderModule(d) {
      return { label: d.label };
    }
    createRenderPipeline(d) {
      return { label: d.label };
    }
    createCommandEncoder(d) {
      return new GPUCommandEncoder(d);
    }
    createQuerySet(d) {
      return { data: new BigUint64Array(d.count), destroy() {} };
    }
  }
  class GPUAdapter {
    features = new Set(["timestamp-query"]);
    requestDevice(d) {
      assert.deepEqual(Array.from(d.requiredFeatures), ["timestamp-query"]);
      return Promise.resolve(new GPUDevice());
    }
  }
  const window = {},
    ctx = vm.createContext({
      window,
      document: {},
      MutationObserver: class {
        observe() {}
      },
      GPUQueue,
      GPUAdapter,
      GPUCommandEncoder,
      GPUDevice,
      GPUTexture,
      GPURenderPassEncoder,
      GPUComputePassEncoder,
      GPUBufferUsage: {
        QUERY_RESOLVE: 1,
        COPY_SRC: 2,
        COPY_DST: 4,
        MAP_READ: 8,
      },
      GPUMapMode: { READ: 1 },
      performance: { now: stamp, getEntriesByName: (k) => entries[k] ?? [] },
      BigUint64Array,
    });
  vm.runInContext("(" + installBeautyProbe.toString() + ")()", ctx);
  return {
    api: window.__beautyProbe,
    adapter: new GPUAdapter(),
    stamp,
    entry: (name, start, end, detail) => {
      entries[name] = [{ startTime: start, duration: end - start, detail }];
    },
  };
}
test("first beauty attribution keeps lead-in out, resolves timestamps after readiness and preserves bytes and pass membership", async () => {
  const f = fakePlatform(),
    device = await f.adapter.requestDevice({});
  const primeStart = f.stamp();
  await device.queue.onSubmittedWorkDone();
  const primeEnd = f.stamp();
  f.entry("biota-windshield-preparation", primeStart, primeEnd, {});
  device.createBuffer({ label: "lead-in", size: 12, usage: 1 });
  const start = f.stamp();
  const texture = device.createTexture({
    label: "opaque color",
    size: [16, 8],
    format: "rgba8unorm",
    mipLevelCount: 2,
    usage: 1,
  });
  const view = texture.createView();
  const vertex = device.createShaderModule({
    label: "vertex_ShadowMaterial",
    code: "abc",
  });
  const pipeline = device.createRenderPipeline({
    label: "ShadowMaterial",
    vertex: { module: vertex },
  });
  const buffer = device.createBuffer({
    label: "buffer",
    size: 200,
    mappedAtCreation: true,
  });
  device.queue.writeBuffer(buffer, 0, new Float32Array(6), 1, 3);
  device.queue.writeBuffer(buffer, 0, new DataView(new ArrayBuffer(15)), 5);
  device.queue.writeTexture(
    { texture },
    new Uint8Array(256),
    { bytesPerRow: 64 },
    [16, 2, 1],
  );
  const enc = device.createCommandEncoder({ label: "main" });
  for (let i = 0; i < 2; i++) {
    const pass = enc.beginRenderPass({
      label: "opaque",
      colorAttachments: [{ view }],
    });
    pass.setPipeline(pipeline);
    pass.draw();
    pass.end();
  }
  device.queue.submit([enc.finish()]);
  await device.queue.onSubmittedWorkDone();
  const end = f.stamp();
  f.entry("biota-first-draw", start, end, { launchMeshes: 14 });
  const settleStart = f.stamp();
  await device.queue.onSubmittedWorkDone();
  const settleEnd = f.stamp();
  f.entry("biota-settled-draw", settleStart, settleEnd, { gullMeshes: 3 });
  f.api.ready = f.stamp();
  const raw = await f.api.finish(),
    s = summarizeBeauty(raw);
  assert.equal(s.cpu.leadInCalls, 1);
  assert.equal(s.cpu.commandBuffers, 1);
  assert.equal(s.gpu.passes, 2);
  assert.equal(s.cpu.recordedApiFamilies.createTexture.knownBytes, 640);
  assert.equal(
    s.cpu.recordedApiFamilies.createBuffer.mappedAtCreationBytes,
    200,
  );
  assert.equal(s.cpu.recordedApiFamilies.writeBuffer.knownBytes, 22);
  assert.equal(s.cpu.recordedApiFamilies.writeTexture.knownBytes, 128);
  assert.equal(s.gpu.passGroups[0].pipelineFamilies.vertex_ShadowMaterial, 2);
  assert.equal(s.gpu.passGroups[0].targets[0].texture, "opaque color");
  assert.equal(s.gpu.passUnionMs, 0.1);
  assert.equal(s.gpu.spanMs, 0.25);
  assert.equal(s.gpu.uninstrumentedGapsInsideSpanMs, 0.15);
  assert.throws(
    () =>
      summarizeBeauty({
        ...raw,
        firstDraw: [{ ...raw.firstDraw[0], start: primeStart - 2 }],
      }),
    /ordinary baseline/,
  );
  assert.throws(
    () => summarizeBeauty({ ...raw, submissions: [] }),
    /No submitted GPU work/,
  );
  const nested = {
    ...raw,
    passes: raw.passes.map((p, i) => ({
      ...p,
      gpuStartNs: i ? "100010000" : "100000000",
      gpuEndNs: i ? "100030000" : "100090000",
    })),
  };
  const overlap = summarizeBeauty(nested).gpu;
  assert.equal(overlap.passSumMs, 0.11);
  assert.equal(overlap.passUnionMs, 0.09);
  assert.equal(overlap.uninstrumentedGapsInsideSpanMs, 0);
  assert.throws(
    () => summarizeBeauty({ ...raw, ready: null }),
    /ordinary baseline/,
  );
  const missing = {
    ...raw,
    passes: raw.passes.map((p) => ({ ...p, submission: 99 })),
  };
  assert.throws(() => summarizeBeauty(missing), /submission boundary/);
});
