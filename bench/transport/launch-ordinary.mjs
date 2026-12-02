/** Capture the ordinary release via the public controls, without the transport fixture. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [address, out, expected, revision] = process.argv.slice(2);
const url = new URL(address);
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  !/^[a-f0-9]{64}$/.test(expected) ||
  !/^[a-f0-9]{40}$/.test(revision)
)
  throw Error('Expected a local release, SHA-256 and git revision');
url.search = new URLSearchParams({
  preset: 'V2',
  quality: 'high',
  weather: 'wet',
  freeze: '1',
  time: '42',
  hideUI: '1',
});
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [],
    vehicleFiles = new Set();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('favicon.ico')) errors.push(m.text());
  });
  page.on('response', (r) => {
    const p = new URL(r.url()).pathname;
    if (p.includes('/vehicles/city-sample/')) vehicleFiles.add(p);
    if (r.status() >= 400 && !p.endsWith('favicon.ico')) errors.push(r.status() + ' ' + p);
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  await page.waitForFunction(() => window.__BIOTA__?.ready, null, { timeout: 180000 });
  const source = await page.locator('script[src]').first().getAttribute('src');
  const hash = (d) => createHash('sha256').update(d).digest('hex');
  const bundle = hash(await (await page.request.get(new URL(source, url).href)).body());
  if (bundle !== expected) throw Error('Wrong ordinary build ' + bundle);
  await page.locator('#show-ui').evaluate((e) => (e.style.visibility = 'hidden'));
  await page.evaluate(() => window.__BIOTA__.setWeather('noon'));
  await page.waitForFunction(
    () => window.__BIOTA__?.ready && window.__BIOTA__.getDiagnostics(false).weather === 'noon',
    null,
    { timeout: 90000 },
  );
  const state = await page.evaluate(async () => {
    if (window.__BIOTA_TRANSPORT__) throw Error('Private transport fixture enabled');
    const app = window.__BIOTA__;
    app.freeze(true);
    app.setTime(42);
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    app.setPreset('V4');
    app.setTime(42);
    for (let i = 0; i < 64; i++) await new Promise(requestAnimationFrame);
    return app.getDiagnostics(false);
  });
  if (
    errors.length ||
    state.commit !== revision ||
    state.sourceDirty !== false ||
    state.backend !== 'webgpu' ||
    state.adapter.architecture !== 'rdna-3' ||
    state.weather !== 'noon' ||
    state.time !== 42 ||
    state.quality !== 'high' ||
    state.outputResolution.width !== 1920 ||
    state.outputResolution.height !== 1080 ||
    state.preset !== 'V4' ||
    state.errors.length ||
    state.assetErrors.length ||
    state.geometryErrors.length ||
    vehicleFiles.size !== 7
  )
    throw Error(
      'Unexpected ordinary release ' + JSON.stringify({ errors, state, vehicleFiles: [...vehicleFiles] }),
    );
  const png = await page.screenshot({ path: path.join(out, 'V4-noon.png') });
  await writeFile(
    path.join(out, 'ordinary.json'),
    JSON.stringify(
      {
        url: url.href,
        bundle,
        sha256: hash(png),
        settleFrames: 64,
        diagnostics: state,
        vehicleFiles: [...vehicleFiles].sort(),
        errors,
      },
      null,
      2,
    ) + '\n',
  );
  console.log('Ordinary V4 clean build', state.commit, hash(png));
} finally {
  await browser.close();
}
