/** Confirm that the ordinary compiled cabin receives the selected optical weights. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { installGPUTimestamps } from './world-timestamps.mjs';
const [base, digest, source, out] = process.argv.slice(2);
const url = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !out)
  throw Error('Use a local immutable build and registered range');
url.search = new URLSearchParams({
  preset: 'V5',
  weather: 'noon',
  time: '42',
  quality: 'high',
  freeze: '1',
  transportFixture: '1',
  hideUI: '1',
});
const reference = JSON.parse(await readFile(path.join(source, 'range.json'), 'utf8'));
const registration = JSON.parse(await readFile(path.join(source, 'capture.json'), 'utf8'));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: false });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(installGPUTimestamps);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__BIOTA__?.ready, null, { timeout: 180000 });
  const js = await page.locator('script[src]').first().getAttribute('src');
  const bundle = createHash('sha256')
    .update(await (await page.request.get(new URL(js, url).href)).body())
    .digest('hex');
  if (digest !== bundle) throw Error('Unexpected source ' + bundle);
  const controls = Object.fromEntries(
    ['V5', 'V7'].map((k) => [
      k,
      {
        world: registration.info.cameras[k].world,
        points: reference[k].directSamples.map((p) => ({ x: p.x, y: p.y, expected: p.fineDepthFull })),
      },
    ]),
  );
  const data = await page.evaluate(async (controls) => {
    const a = window.__BIOTA_TRANSPORT__,
      app = window.__BIOTA__,
      d = app.getDiagnostics(false);
    if (d.backend !== 'webgpu' || d.adapter.architecture !== 'rdna-3') throw Error('Native adapter required');
    const poses = {},
      cabin = a.atmosphere.csm.cabinSun;
    for (const preset of ['V5', 'V7']) {
      app.setPreset(preset);
      app.setTime(42);
      for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame);
      poses[preset] = a.camera.clone(false);
      if (poses[preset].matrixWorld.toArray().some((v, i) => Math.abs(v - controls[preset].world[i]) > 1e-8))
        throw Error('Mismatched camera ' + preset);
    }
    a.stopLoop();
    const hero = a.scene.getObjectByName('CarConcept-unbranded-licensed-hero'),
      members = new Set(),
      exterior = [],
      receivers = [],
      idSurfaces = [];
    hero.traverse((o) => {
      members.add(o);
    });
    hero.traverseVisible((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      const material = o.material.name;
      const label = /driver-skin|driver-anatomical-skin|driver-hand-knuckles/i.test(material)
        ? 1
        : /driver-cotton-shirt|driver-ribbed|driver-sleeve/i.test(material)
          ? 2
          : /InteriorDash|InteriorSteeringDash|InteriorRubber|Gasket/i.test(o.name)
            ? 3
            : 0;
      if (!label) return;
      idSurfaces.push({ o, original: o.material, label });
      if (o.receiveShadow) receivers.push(o);
    });
    a.scene.traverse((o) => {
      if (o.isMesh && o.castShadow && !members.has(o)) exterior.push(o);
    });
    const luma = (f, p) => {
      const i = 4 * (p.y * f.width + p.x),
        d = f.data;
      return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    };
    async function settled(locked) {
      a.camera.copy(locked, false);
      a.camera.updateMatrixWorld(true);
      await new Promise(requestAnimationFrame);
      a.pipeline.render();
      let prior;
      for (let i = 0; i < 6; i++) {
        a.camera.copy(locked, false);
        a.camera.updateMatrixWorld(true);
        await new Promise(requestAnimationFrame);
        const field = await a.captureLinear('direct');
        const hash = Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', field.data.buffer)),
          (v) => v.toString(16).padStart(2, '0'),
        ).join('');
        if (hash === prior) return { field, hash };
        prior = hash;
      }
      throw Error('Unstable fixed-camera readback');
    }
    const report = {
      adapter: d.adapter,
      commit: d.commit,
      sourceDirty: d.sourceDirty,
      cascades: a.atmosphere.csm.lights.length,
      views: {},
    };
    for (const preset of ['V1', 'V5', 'V7', 'V2']) {
      app.setPreset(preset);
      if (poses[preset]) a.camera.copy(poses[preset], false);
      a.camera.updateMatrixWorld(true);
      const locked = a.camera.clone(false);
      a.pipeline.resetHistory();
      const { field, hash } = await settled(locked);
      const near = !!controls[preset],
        s = cabin.light.shadow,
        row = {
          weight: cabin.weight.value,
          updates: s.autoUpdate,
          normalBias: s.normalBias,
          depthBias: s.bias,
          digest: hash,
          width: field.width,
          height: field.height,
        };
      if (
        Math.abs(row.normalBias - 0.0065) > 1e-10 ||
        Math.abs(row.depthBias + 0.000012) > 1e-12 ||
        row.weight !== Number(near) ||
        row.updates !== near
      )
        throw Error('The shipping weights or range differ ' + preset + ' ' + JSON.stringify(row));
      if (near) {
        const deltas = controls[preset].points.map((p) => {
          const k = 4 * (p.y * field.width + p.x),
            v = field.data;
          return Math.abs(0.2126 * v[k] + 0.7152 * v[k + 1] + 0.0722 * v[k + 2] - p.expected);
        });
        row.registeredPoints = deltas.length;
        row.maximumDifference = Math.max(...deltas);
        row.meanDifference = deltas.reduce((s, v) => s + v, 0) / deltas.length;
        row.different = deltas.filter((v) => v > 1e-6).length;
        a.pipeline.resetHistory();
        for (let i = 0; i < 20; i++) {
          await new Promise(requestAnimationFrame);
          a.pipeline.render();
        }
        row.image = a.renderer.domElement.toDataURL('image/png').split(',')[1];
        const cpu = [];
        window.__worldTimes.arm();
        for (let i = 0; i < 32; i++) {
          await new Promise(requestAnimationFrame);
          const t = performance.now();
          a.pipeline.render();
          cpu.push(performance.now() - t);
        }
        row.cpu = cpu;
        row.activeGpu = (await window.__worldTimes.collect(32)).frames.map((f) => f.passMs);
        const points = controls[preset].points;
        row.samples = points.map((p) => ({ x: p.x, y: p.y, ordinary: luma(field, p), expected: p.expected }));
        try {
          for (const o of exterior) o.castShadow = false;
          const car = await settled(locked);
          for (const [i, p] of points.entries()) row.samples[i].car = luma(car.field, p);
        } finally {
          for (const o of exterior) o.castShadow = true;
        }
        try {
          for (const o of receivers) o.receiveShadow = false;
          const open = await settled(locked);
          for (const [i, p] of points.entries()) row.samples[i].open = luma(open.field, p);
        } finally {
          for (const o of receivers) o.receiveShadow = true;
        }
        // Repeat the material-ID intervention made by the frozen parameter sweep.
        // Keep the initial ordinary acquisition available independently above.
        const tags = new Map();
        try {
          for (const { o, original, label } of idSurfaces) {
            if (!tags.has(original)) {
              const tag = original.clone();
              tag.color?.setRGB(Number(label === 1), Number(label === 2), Number(label === 3));
              tag.map = null;
              tag.vertexColors = false;
              tags.set(original, tag);
            }
            o.material = tags.get(original);
          }
          await a.captureLinear('albedo');
        } finally {
          for (const { o, original } of idSurfaces) {
            o.material = original;
            original.needsUpdate = true;
          }
          a.renderer.shadowMap.needsUpdate = true;
          for (const tag of tags.values()) tag.dispose();
        }
        const repeated = await settled(locked);
        for (const [i, p] of points.entries()) row.samples[i].restored = luma(repeated.field, p);
        row.originalAfterRestorationDigest = repeated.hash;
      }
      report.views[preset] = row;
    }
    return report;
  }, controls);
  const previousHashes = JSON.parse(await readFile(path.join(source, 'stability.json'), 'utf8'));
  for (const preset of ['V1', 'V2']) {
    const record = previousHashes.find((c) => c.label === preset + ' range close');
    data.views[preset].matchesRegisteredFarDigest = record?.digest === data.views[preset].digest;
  }
  for (const [preset, row] of Object.entries(data.views)) {
    if (row.image) {
      await writeFile(path.join(out, preset + '.png'), Buffer.from(row.image, 'base64'));
      delete row.image;
    }
  }
  data.bundle = bundle;
  data.registeredBundle = registration.bundle;
  data.errors = errors;
  data.matchesEveryRawSample = Object.values(data.views).every((r) => !(r.different > 0));
  await writeFile(path.join(out, 'release.json'), JSON.stringify(data, null, 2));
  console.log(Object.entries(data.views).map(([k, r]) => [k, r.different, r.maximumDifference]));
  if (errors.length) throw Error('Ordinary shader emitted errors');
} finally {
  await browser.close();
}
