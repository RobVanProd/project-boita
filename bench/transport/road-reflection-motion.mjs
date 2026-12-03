import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import path from 'node:path';

const [base, output] = process.argv.slice(2);
if (!output || new URL(base).hostname !== '127.0.0.1') throw Error('Use local preview and output path');
const width = 1280, height = 720, frames = 60, fps = 30;
const eye = [-32.86197500711776, 3.88, -15.8];
const aim = [-31.222518711856036, 2.78, -21.9];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('favicon')) errors.push(message.text());
  });
  const url = new URL('/?transportFixture=1&quality=high&hideUI=1&freeze=1&time=42&preset=V3&weather=wet', base);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__BIOTA__?.ready ||
    document.querySelector('#unsupported')?.hidden === false, null, { timeout: 170000 });
  const environment = await page.evaluate(() => {
    const a = window.__BIOTA_TRANSPORT__, app = window.__BIOTA__;
    if (!a?.trafficReflections?.supportStudy) throw Error('Study-only shader is required');
    a.stopLoop();
    app.setPreset('V2');
    const diagnostic = app.getDiagnostics(false);
    if (diagnostic.backend !== 'webgpu' || diagnostic.adapter.architecture !== 'rdna-3') throw Error('Native AMD WebGPU required');
    document.getElementById('show-ui').style.visibility = 'hidden';
    a.controls.minPolarAngle = 0;
    a.controls.maxPolarAngle = Math.PI;
    a.controls.minDistance = 0;
    a.controls.maxDistance = Infinity;
    a.camera.fov = 49;
    a.camera.near = .1;
    a.camera.far = 2400;
    a.camera.updateProjectionMatrix();
    return { adapter: diagnostic.adapter, commit: diagnostic.commit,
      wetness: a.atmosphere.state.wetness, sky: a.atmosphere.skyAsset.id };
  });
  await mkdir(output, { recursive: true });
  const results = {};
  for (const [label, mode] of [['previous', 0], ['corrected', 2]]) {
    const dir = path.join(output, label);
    await mkdir(dir, { recursive: true });
    results[label] = [];
    for (let i = 0; i < frames; i++) {
      const state = await page.evaluate(async ({ i, frames, eye, aim, mode }) => {
        const a = window.__BIOTA_TRANSPORT__, app = window.__BIOTA__;
        const t = i / (frames - 1);
        const seconds = 41.65 + .85 * t;
        const x = -.36 + t * .68;
        a.trafficReflections.supportStudy.value = mode;
        const reset = a.pipeline.resetHistory;
        if (i) a.pipeline.resetHistory = () => {};
        try { app.setTime(seconds); }
        finally { a.pipeline.resetHistory = reset; }
        a.camera.position.set(eye[0] + x, eye[1], eye[2] - .17 * t);
        a.controls.target.set(aim[0] + .52 * x, aim[1], aim[2]);
        a.camera.lookAt(a.controls.target);
        a.controls.update();
        const render = () => new Promise(resolve => requestAnimationFrame(() => { a.pipeline.render(); resolve(); }));
        if (!i) for (let step = 0; step < 40; step++) await render();
        else await render();
        return { time: seconds, camera: a.camera.matrixWorld.toArray(), projection: a.camera.projectionMatrix.toArray() };
      }, { i, frames, eye, aim, mode });
      if (errors.length) throw Error(errors.join('\n').slice(0, 6000));
      await page.screenshot({ path: path.join(dir, String(i).padStart(3, '0') + '.png') });
      results[label].push(state);
    }
    console.log(label, results[label].length, 'native frames');
  }
  if (JSON.stringify(results.previous) !== JSON.stringify(results.corrected)) throw Error('Motion cameras diverged');
  await writeFile(path.join(output, 'motion.json'), JSON.stringify({ environment, width, height, fps, states: results.previous }, null, 2));
} finally {
  await browser.close();
}
