import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [server, directory, expected, ...weatherList] = process.argv.slice(2);
if (!directory || new URL(server).hostname !== '127.0.0.1' || !/^[a-f0-9]{64}$/.test(expected)) throw Error('Supply local study, output and bundle SHA');
const weather = weatherList.length ? weatherList : ['dusk', 'sunset'];
const crop = { x: 700, y: 735, width: 215, height: 280 };
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const cases = [];
try {
  for (const condition of weather) {
    if (condition !== 'sunset' && condition !== 'dusk') throw Error('Unexpected water fixture weather');
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().includes('favicon')) {
        errors.push(message.text());
        console.error(message.text().slice(0, 3000));
      }
    });
    await page.exposeFunction('saveShadowLayer', async (name, encoded) => {
      if (!/^(dusk|sunset)-(stock|solar)\.f32$/.test(name)) throw Error('Invalid layer');
      await writeFile(path.join(directory, name), Buffer.from(encoded, 'base64'));
    });
    const url = new URL('/?solarStudy=1&transportFixture=1&quality=high&hideUI=1&freeze=1&time=42&preset=V3&weather=' + condition, server);
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__BIOTA__?.ready ||
      document.querySelector('#unsupported')?.hidden === false, null, { timeout: 178000 });
    const js = await page.locator('script[src]').first().getAttribute('src');
    const bundle = createHash('sha256').update(await (await page.request.get(new URL(js, url).href)).body()).digest('hex');
    if (bundle !== expected) throw Error('Unexpected water study bundle ' + bundle);
    const meta = await page.evaluate(condition => {
      const a = window.__BIOTA_TRANSPORT__, app = window.__BIOTA__, study = window.__WATER_SUN_STUDY__;
      if (!a || !study) throw Error('No native water study fixture');
      a.stopLoop();
      const diagnostics = app.getDiagnostics(false);
      if (diagnostics.backend !== 'webgpu' || diagnostics.adapter.architecture !== 'rdna-3' ||
          diagnostics.weather !== condition || diagnostics.time !== 42 || diagnostics.preset !== 'V3') {
        throw Error('Incorrect native water fixture');
      }
      document.getElementById('show-ui').style.visibility = 'hidden';
      return { condition, version: diagnostics.commit, gpu: diagnostics.adapter,
        time: diagnostics.time, camera: a.camera.matrixWorld.toArray(), projection: a.camera.projectionMatrix.toArray(),
        sun: a.atmosphere.state.sunDirection.toArray() };
    }, condition);
    for (const [label, value] of [['stock', 0], ['solar', 1]]) {
      await page.evaluate(async ({ label, value, condition, crop }) => {
        const a = window.__BIOTA_TRANSPORT__, study = window.__WATER_SUN_STUDY__;
        study.candidate.value = value;
        study.showVisibility.value = 1;
        const draw = () => new Promise(resolve => requestAnimationFrame(() => { a.pipeline.render(); resolve(); }));
        for (let i = 0; i < 4; i++) await draw();
        const { width, height, data } = await a.captureLinear('beauty-linear');
        if (width !== 1920 || height !== 1080 || data.length !== 1920 * 1080 * 4) throw Error('Unexpected visibility buffer size');
        const layer = new Float32Array(crop.width * crop.height * 4);
        for (let row = 0; row < crop.height; row++) {
          const start = ((crop.y + row) * width + crop.x) * 4;
          layer.set(data.subarray(start, start + crop.width * 4), row * crop.width * 4);
        }
        if (!layer.every(Number.isFinite)) throw Error('Nonfinite water visibility');
        const reader = new FileReader(), blob = new Blob([layer]);
        const encoded = await new Promise(resolve => {
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(blob);
        });
        await window.saveShadowLayer(condition + '-' + label + '.f32', encoded);
        study.showVisibility.value = 0;
        a.pipeline.resetHistory();
        for (let i = 0; i < 32; i++) await draw();
      }, { label, value, condition, crop });
      if (errors.length) throw Error(errors.join('\n').slice(0, 7000));
      await page.screenshot({ path: path.join(directory, condition + '-' + label + '.png') });
      cases.push({ ...meta, label, bundle });
      console.log('Captured ' + condition + ' ' + label);
    }
    await page.close();
  }
  await writeFile(path.join(directory, 'capture.json'), JSON.stringify({ crop, cases }, null, 2));
} finally {
  await browser.close();
}
