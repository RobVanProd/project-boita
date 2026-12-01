import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameTelemetry, summarizeTimings } from '../src/tools/telemetry';
import { classifyAdapter, evaluatePerformance, hardwareEligibility } from '../src/tools/validation';

test('percentiles use observed intervals and retain isolated stalls', () => {
  const values = Array.from({ length: 100 }, (_, i) => i < 94 ? 16 : i < 99 ? 34 : 125);
  assert.deepEqual(summarizeTimings(values), { p50: 16, p95: 34, p99: 34, mean: 18.0 - 0.01, max: 125 });
  assert.equal(summarizeTimings([]), null);
});

test('unsupported GPU timing is null; CPU/frame intervals are never substituted', () => {
  const telemetry = new FrameTelemetry();
  telemetry.recordFrame({ timestampMs: 100 });
  telemetry.recordFrame({ timestampMs: 116, cpuUpdateMs: 2, cpuSubmitMs: 3 });
  telemetry.recordFrame({ timestampMs: 132, cpuUpdateMs: 2, cpuSubmitMs: 3 });
  const report = telemetry.snapshot();
  assert.equal(report.gpuMs, null);
  assert.equal(report.fps, 62.5);
  assert.equal(report.cpuUpdateMs?.p95, 2);
  assert.equal(report.frameIntervalMs?.p95, 16);
  assert.equal(report.frames[0].gpuMs, null);
});

test('overflow and invalid samples remain visible and reset clears warm-up', () => {
  const telemetry = new FrameTelemetry(2);
  [0, 16, 32, 156, Number.NaN, 150].forEach((timestampMs) => telemetry.recordFrame({ timestampMs }));
  const report = telemetry.snapshot();
  assert.equal(report.droppedSamples, 1);
  assert.equal(report.invalidSamples, 2);
  assert.equal(report.warmStalls.length, 1);
  assert.equal(report.warmStalls[0].intervalMs, 124);
  telemetry.reset();
  assert.equal(telemetry.snapshot().sampleCount, 0);
  assert.equal(telemetry.snapshot().gpuMs, null);
  assert.equal(telemetry.snapshot().droppedSamples, 0);
});

test('bounded UI summaries do not discard old stalls from complete evidence', () => {
  const telemetry = new FrameTelemetry();
  let now = 0;
  telemetry.recordFrame({ timestampMs: now });
  for (let i = 0; i < 1000; i++) {
    now += i === 3 ? 151 : 16;
    telemetry.recordFrame({ timestampMs: now });
  }
  const ui = telemetry.recentSummary();
  assert.equal(ui.scope, 'rolling-ui-window');
  assert.equal(ui.sampleCount, 240);
  assert.equal(ui.retainedSampleCount, 1000);
  assert.equal(ui.warmStallCount, 0);
  const full = telemetry.snapshot();
  assert.equal(full.frames.length, 1000);
  assert.equal(full.warmStalls.length, 1);
  assert.equal(full.frameIntervalMs?.max, 151);
  const compact = telemetry.snapshot(false);
  assert.deepEqual(compact.frameIntervalMs, full.frameIntervalMs);
  assert.equal(compact.samplesIncluded, false);
  assert.equal(compact.frames.length, 0);
  assert.equal(compact.warmStalls[0].intervalMs, 151);
  const deviceReport = telemetry.recentSnapshot(60);
  assert.equal(deviceReport.scope, 'rolling-ui-window');
  assert.equal(deviceReport.frames.length, 60);
  assert.equal(deviceReport.frames[0].index, 940);
  assert.equal(deviceReport.retainedSampleCount, 1000);
  deviceReport.frames[0].intervalMs = 999;
  assert.equal(telemetry.snapshot().frames[940].intervalMs, 16);
  assert.throws(() => telemetry.recentSnapshot(1201), /1–1200/);
  assert.equal(telemetry.snapshot().frames.length, 1000);
});

test('backend acceptance rejects software and unknown identities even with WebGPU', () => {
  for (const description of ['Google SwiftShader', 'Mesa llvmpipe', 'Intel software adapter', 'Microsoft Basic Render Driver', 'Mesa lavapipe']) {
    const adapter = { vendor: 'intel', description, isFallbackAdapter: false };
    assert.equal(classifyAdapter(adapter), 'software');
    assert.equal(hardwareEligibility({ backend: 'webgpu', adapter }).eligible, false);
  }
  assert.equal(classifyAdapter({ vendor: 'amd', description: 'Radeon RX 7900 XTX', isFallbackAdapter: true }), 'software');
  assert.equal(hardwareEligibility({ backend: 'webgpu', adapter: { isFallbackAdapter: false } }).eligible, false);
  assert.equal(hardwareEligibility({ backend: 'webgl', adapter: { vendor: 'amd' } }).eligible, false);
  assert.equal(hardwareEligibility({ backend: 'unavailable', adapter: null }).eligible, false);
  assert.equal(hardwareEligibility({ backend: 'webgpu', adapter: { vendor: 'amd', description: 'AMD Radeon RX 7900 XTX' } }).eligible, true);
});

test('performance gate requires a complete measured duration on hardware', () => {
  const telemetry = new FrameTelemetry();
  for (let i = 0; i <= 3600; i++) telemetry.recordFrame({ timestampMs: i * (1000 / 60) });
  const hardware = { backend: 'webgpu' as const, adapter: { vendor: 'amd' } };
  assert.equal(evaluatePerformance(hardware, telemetry.snapshot()).status, 'PASS');
  assert.equal(evaluatePerformance(hardware, telemetry.snapshot(false)).status, 'BLOCKED');
  assert.equal(evaluatePerformance({ ...hardware, adapter: { description: 'SwiftShader' } }, telemetry.snapshot()).status, 'BLOCKED');
  assert.equal(evaluatePerformance(hardware, telemetry.snapshot(), 61).status, 'BLOCKED');
  const slow = new FrameTelemetry();
  for (let i = 0; i <= 1500; i++) slow.recordFrame({ timestampMs: i * 40 });
  assert.equal(evaluatePerformance(hardware, slow.snapshot()).status, 'FAIL');
});
