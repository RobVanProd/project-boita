import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const [address, output, run = 'smoke'] = process.argv.slice(2);
if (!output || new URL(address).hostname !== '127.0.0.1') throw Error('Use a local Vite server and output path');
const url = new URL('/?transportFixture=1&quality=high&hideUI=1&freeze=1&time=42&preset=V3&weather=noon', address);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('requestfailed', request => console.error('REQUEST FAILED', request.url(), request.failure()));
  page.on('response', response => { if (response.status() >= 400) console.error('HTTP', response.status(), response.url()); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || (message.type() === 'warning' && /webgpu|wgsl|validation|shader/i.test(message.text()))) {
      errors.push(message.text());
      console.error(message.text().slice(0, 1400));
    }
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__BIOTA__?.ready ||
    document.getElementById('unsupported')?.hidden === false, null, { timeout: 170000 });
  const ready = await page.evaluate(async () => {
    const app = window.__BIOTA_TRANSPORT__;
    if (!app) throw Error(document.querySelector('#unsupported-message')?.textContent || 'BIOTA test API missing');
    app.stopLoop();
    const d = window.__BIOTA__.getDiagnostics(false);
    if (d.backend !== 'webgpu' || !d.adapter.vendor || /swiftshader|software|llvmpipe/i.test(JSON.stringify(d.adapter))) {
      throw Error('Native WebGPU required');
    }
    const { openOakDepthFixture } = await import('/bench/transport/oak-depth-fixture.ts');
    const camera = app.camera.clone();
    window.oakDepth = await openOakDepthFixture('/oak-depth-atlas/', app.renderer, app.scene, camera);
    return {
      source: window.oakDepth.source, specimens: window.oakDepth.specimens, adapter: d.adapter,
      camera: camera.matrixWorld.toArray(), projection: camera.projectionMatrix.toArray(),
    };
  });
  console.log(JSON.stringify(ready));
  await mkdir(output, { recursive: true });
  const names = [];
  async function frame(id, mode, shot, angle, radius, diagnostic, distance, registered) {
    const params = [id, mode, angle, radius, diagnostic, distance, registered];
    const { bytes, ...meta } = await page.evaluate(args => window.oakDepth.render(...args), params);
    if (errors.length) throw Error(errors.join('\n').slice(0, 4000));
    const { width, height, supersample } = meta;
    const name = id + '-' + shot + '-' + mode + '.png';
    if (bytes.length !== width * height * supersample ** 2 * 4) throw Error('Unexpected packed image size');
    if (!bytes.some((x, i) => i % 4 === 0 && x > 0)) throw Error('No foreground in ' + name);
    await writeFile(path.join(output, name), PNG.sync.write({
      width: width * supersample, height: height * supersample, data: Buffer.from(bytes),
    }));
    names.push({ image: name, id, mode, shot, angle, radius, diagnostic, distance, registered, ...meta });
  }
  for (const id of ready.specimens) {
    for (const mode of ['mesh', 'flat', 'depth']) {
      await frame(id, mode, 'registered', 0, 1, 'coverage', 0, true);
      await frame(id, mode, 'beauty', 0, 1, 'beauty', 0, true);
    }
    console.log('Captured registered controls for ' + id);
    if (run === 'smoke') continue;
    for (const angle of [-20, -17.5, -15, -12.5, -10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20]) {
      for (const mode of ['mesh', 'flat', 'depth']) {
        await frame(id, mode, 'orbit-' + (angle + 20), angle, 1, 'coverage', 0, false);
      }
    }
    for (const distance of [-1.5, 0, 1.5]) {
      for (const mode of ['mesh', 'flat', 'depth']) {
        await frame(id, mode, 'occlusion-' + (distance + 1.5), 0, 1, 'blocker', distance, false);
      }
    }
    console.log('Captured orbit and depth controls for ' + id);
  }
  await writeFile(path.join(output, 'receipt.json'), JSON.stringify({ ...ready, run, frames: names }, null, 2));
} finally {
  await browser.close();
}
