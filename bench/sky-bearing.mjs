/** Capture the noon roadside sky and the actual display camera for the CPU bearing check. */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values: options } = parseArgs({ options: {
  url: { type: 'string', default: 'http://localhost:4173' },
  out: { type: 'string' },
  channel: { type: 'string', default: 'chrome' },
  headed: { type: 'boolean', default: false },
  help: { type: 'boolean', default: false },
} });
if (options.help || !options.out) {
  console.log('node bench/sky-bearing.mjs --url=http://localhost:4173 --out=bench/results/sky-current [--channel=chrome] [--headed]');
  process.exit(options.help ? 0 : 2);
}

const out = path.resolve(options.out);
const dimensions = { width: 960, height: 540 };
const url = new URL(options.url);
for (const [key, value] of Object.entries({ quality: 'high', weather: 'noon', preset: 'V2', time: '42', freeze: '1', hideUI: '1' })) {
  url.searchParams.set(key, value);
}
await mkdir(out, { recursive: true });
const writeJSON = (name, value) => writeFile(path.join(out, name), JSON.stringify(value, null, 2));
await writeJSON('pose.json', {}); // An interrupted capture cannot reuse a previous complete manifest.
await writeJSON('capture.json', { status: 'INCOMPLETE', url: url.href });
const browser = await chromium.launch({ channel: options.channel, headless: !options.headed });
try {
  const page = await browser.newPage({ viewport: dimensions, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const hooks = new EventTarget();
    globalThis.__THREE_DEVTOOLS__ = hooks;
    hooks.addEventListener('observe', ({ detail: scene }) => {
      if (!scene?.isScene) return;
      const original = scene.onBeforeRender;
      scene.onBeforeRender = function (renderer, targetScene, camera, ...rest) {
        original.call(this, renderer, targetScene, camera, ...rest);
        if (targetScene.name === 'Tidewater Reach' && camera.isPerspectiveCamera) {
          window.__skyBearingCamera = { world: camera.matrixWorld.toArray(), fov: camera.fov, aspect: camera.aspect };
        }
      };
    });
  });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__BIOTA__?.ready, null, { timeout: 120_000 });
  const frames = count => page.evaluate(async count => {
    for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
  }, count);
  const poses = {};
  async function capture(name, expectedTime = 42) {
    const recorded = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const canvas = document.querySelector('#world');
      const diagnostics = window.__BIOTA__.getDiagnostics(false);
      return {
        pose: window.__skyBearingCamera,
        png: canvas.toDataURL('image/png').split(',')[1],
        frozen: diagnostics.frozen,
        time: diagnostics.time,
      };
    });
    if (!recorded.pose || !recorded.frozen || recorded.time !== expectedTime) {
      throw new Error('Missing display camera or wrong simulation clock at ' + name);
    }
    poses[name] = { ...recorded.pose, time: recorded.time };
    await writeFile(path.join(out, name + '.png'), Buffer.from(recorded.png, 'base64'));
  }

  await frames(40);
  await capture('fixed-42');
  await page.evaluate(() => window.__BIOTA__.setTime(102));
  await frames(40);
  await capture('fixed-102', 102);
  await page.evaluate(() => window.__BIOTA__.setTime(42));
  await frames(36);
  await page.keyboard.down('d');
  await page.waitForTimeout(700);
  await page.keyboard.up('d');
  await frames(36);
  await capture('translated');
  await page.mouse.move(418, 220);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(418 + i * 2.6, 220 + i * .45);
    await frames(1);
    await capture('yaw-' + String(i).padStart(2, '0'));
  }
  await page.mouse.up();

  const d = await page.evaluate(() => window.__BIOTA__.getDiagnostics(false));
  const problems = [...errors, ...d.errors, ...d.assetErrors, ...d.geometryErrors];
  if (!d.ready || d.backend !== 'webgpu' || d.quality !== 'high' || d.preset !== 'V2' || d.weather !== 'noon'
      || d.internalResolution.width !== dimensions.width || d.internalResolution.height !== dimensions.height || problems.length) {
    throw new Error('Unexpected sky capture configuration or runtime failure ' + JSON.stringify(problems));
  }
  await writeJSON('pose.json', poses);
  await writeJSON('capture.json', { status: 'COMPLETE', url: url.href, resolution: dimensions, commit: d.commit,
    sourceDirty: d.sourceDirty, adapter: d.adapter, threeRevision: d.threeRevision, browser: d.browser, count: Object.keys(poses).length });
  console.log('Captured 13 roadside sky poses in ' + out);
} catch (error) {
  await writeJSON('capture.json', { status: 'FAILED', url: url.href, error: String(error) });
  throw error;
} finally {
  await browser.close();
}
