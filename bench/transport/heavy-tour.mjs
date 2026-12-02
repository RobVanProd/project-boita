/** Registered 44–52 s heavy-tour samples. Submission, native counts and GPU timing are separate passes. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Vector3 } from 'three';
import { reviewCameraPose } from '../../src/core/review-camera.ts';
import { installSubmissionAudit } from './submission-instrument.mjs';
import { installGPUTimestamps } from './world-timestamps.mjs';
const [origin, output, expected, mode = 'pace'] = process.argv.slice(2);
const url = new URL(origin);
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  !output ||
  !/^[a-f0-9]{64}$/.test(expected) ||
  !['pace', 'trace'].includes(mode)
)
  throw Error('Supply local release, output, exact module SHA256 and pace or trace');
url.search = new URLSearchParams({
  preset: 'V6',
  time: '86',
  quality: 'high',
  weather: 'wet',
  transportFixture: '1',
  freeze: '1',
  hideUI: '1',
});
const poses = Array.from({ length: 240 }, (_, i) => {
  const s = 44 + i / 30,
    p = new Vector3(),
    t = new Vector3();
  reviewCameraPose(s, p, t);
  return { second: 42 + s, eye: p.toArray(), target: t.toArray() };
});
await mkdir(output, { recursive: true });
const save = (name, value) => writeFile(path.join(output, name), JSON.stringify(value) + '\n');
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] });
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.bringToFront();
  if (mode === 'trace') await p.addInitScript(installGPUTimestamps);
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(
    () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
    null,
    { timeout: 240000 },
  );
  const module = await p.locator('script[src]').first().getAttribute('src');
  if (
    createHash('sha256')
      .update(await (await p.request.get(new URL(module, url).href)).body())
      .digest('hex') !== expected
  )
    throw Error('Mismatched runtime');
  const info = await p.evaluate(async (poses) => {
    const a = window.__BIOTA__,
      t = window.__BIOTA_TRANSPORT__,
      p = t.pipeline;
    if (!a?.ready || !document.hasFocus()) throw Error('Unavailable/replaced native render');
    await t.stopLoop();
    const d = a.getDiagnostics(false);
    if (
      d.backend !== 'webgpu' ||
      d.adapter.architecture !== 'rdna-3' ||
      d.internalResolution.width !== 1920 ||
      d.quality !== 'high'
    )
      throw Error('Unexpected native settings');
    let phase = 0;
    const reset = p.resetHistory,
      gi = p.screenLight,
      update = gi.updateBefore;
    gi.updateBefore = function (frame) {
      const f = Object.create(frame);
      f.frameId = phase;
      return update.call(this, f);
    };
    window.__heavyReset = () => {
      p.resetHistory();
      p.temporal._jitterIndex = 0;
      phase = 0;
    };
    window.__heavyStep = (i) => {
      const pose = poses[i],
        start = performance.now();
      p.resetHistory = () => {};
      try {
        a.setTime(pose.second);
      } finally {
        p.resetHistory = reset;
      }
      t.camera.position.fromArray(pose.eye);
      t.camera.lookAt(...pose.target);
      t.camera.updateMatrixWorld(true);
      const updated = performance.now();
      p.render();
      phase++;
      return { update: updated - start, submit: performance.now() - updated };
    };
    const buffers = new Set();
    let rigidProxies = 0, fleetDepthGroups = 0;
    t.scene.traverse((object) => {
      if (object.name === 'rigid-vehicle-shadow') rigidProxies++;
      if (object.name === 'fleet-depth-transforms' && object.isBatchedMesh) {
        fleetDepthGroups++;
        for (const attribute of Object.values(object.geometry.attributes)) buffers.add(attribute.array.buffer);
        if (object.geometry.index) buffers.add(object.geometry.index.array.buffer);
      }
    });
    return {
      rigidProxies,
      fleetDepthGroups,
      packedDepthBytes: [...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0),
      adapter: d.adapter,
      commit: d.commit,
      sourceDirty: d.sourceDirty,
      profile: d.quality,
      fov: t.camera.fov,
      viewport: [innerWidth, innerHeight],
      fleet: d.assets.filter((a) => a.id.startsWith('city-sample-city-')),
    };
  }, poses);
  await p.evaluate(async () => {
    window.__heavyReset();
    for (let i = 0; i < 240; i++) {
      await new Promise(requestAnimationFrame);
      window.__heavyStep(i);
    }
  });
  if (mode === 'trace') {
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    await p.evaluate(async () => {
      window.__heavyReset();
      for (let i = 0; i < 120; i++) {
        await new Promise(requestAnimationFrame);
        window.__heavyStep(i);
      }
    });
    const { profile } = await cdp.send('Profiler.stop');
    await save('cpu-profile.json', profile);
    await cdp.detach();
    await p.evaluate(installSubmissionAudit);
  }
  const run = await p.evaluate(async (mode) => {
    const t = window.__BIOTA_TRANSPORT__,
      p = t.pipeline,
      stages = {},
      raw = [],
      gpu = [],
      witness = {};
    const scopes = [];
    const observe = (obj, fn, name) => {
      if (!obj?.[fn]) return;
      const orig = obj[fn];
      obj[fn] = function (...args) {
        const start = performance.now();
        const result = orig.apply(this, args);
        stages[name] = (stages[name] ?? 0) + performance.now() - start;
        return result;
      };
    };
    if (mode === 'trace') {
      for (const [obj, fn, name] of [
        [p, 'render', 'whole'],
        [p.scenePass, 'updateBefore', 'mainIncludingShadows'],
        [p.temporal, 'updateBefore', 'temporalIncludingSource'],
        [p.screenLight, 'updateBefore', 'SSGI'],
        [t.trafficReflections, 'prepare', 'wetReflections'],
        [t.windshieldReflections, 'prepare', 'pane'],
      ])
        observe(obj, fn, name);
      t.atmosphere.csm._shadowNodes.forEach((n, i) => observe(n, 'updateBefore', 'cascade' + i));
    }
    for (let rep = 0; rep < (mode === 'pace' ? 2 : 1); rep++) {
      window.__heavyReset();
      let last = null;
      for (let i = 0; i < 240; i++) {
        const now = await new Promise(requestAnimationFrame);
        if (mode === 'trace' && i === 0) window.__worldTimes.arm();
        if (mode === 'trace') window.__submissionAudit.begin(i);
        const { update, submit } = window.__heavyStep(i);
        if (mode === 'trace') scopes.push(window.__submissionAudit.end());
        raw.push({ rep, i, interval: last === null ? null : now - last, submit, update });
        last = now;
        if (mode === 'trace' && i === 24) gpu.push(await window.__worldTimes.collect(16));
      }
    }
    if (mode === 'pace') {
      window.__heavyReset();
      for (let i = 0; i < 240; i++) {
        await new Promise(requestAnimationFrame);
        window.__heavyStep(i);
        if ([0, 70, 143, 238].includes(i)) witness[i] = t.renderer.domElement.toDataURL().split(',')[1];
      }
    }
    return {
      raw,
      stages,
      scopes,
      gpu,
      witness,
      audit: mode === 'trace' ? window.__submissionAudit.finish() : null,
      errors: window.__BIOTA__.getDiagnostics(false).errors,
    };
  }, mode);
  if (errors.length || run.errors.length) throw Error([...errors, ...run.errors].join('\n'));
  for (const [i, data] of Object.entries(run.witness))
    await writeFile(path.join(output, mode + '-' + i + '.png'), Buffer.from(data, 'base64'));
  delete run.witness;
  await save(mode + '.json', { bundle: expected, mode, info, ...run });
  console.log(mode, run.raw.length);
} finally {
  await browser.close();
}
