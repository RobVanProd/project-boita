import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { installBufferCapture } from './census-buffers.mjs';

const [base, out, sha256] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const url = new URL(base);
url.search = new URLSearchParams({
  quality: 'high',
  hideUI: '1',
  preset: 'V2',
  weather: 'noon',
  freeze: '1',
  time: '42',
  transportFixture: '1',
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await installBufferCapture(page, out);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__BIOTA_TRANSPORT__ && window.__BIOTA__.ready, null, {
    timeout: 240000,
  });
  const script = await page.locator('script[src]').first().getAttribute('src');
  const entry = await page.request.get(new URL(script, url).href);
  const hash = createHash('sha256')
    .update(await entry.body())
    .digest('hex');
  if (hash !== sha256) throw Error('Unexpected production bundle ' + hash);
  const controls = await page.evaluate(async () => {
    const api = window.__BIOTA__,
      tools = window.__BIOTA_TRANSPORT__,
      rows = [];
    tools.stopLoop();
    for (const weather of ['noon', 'wet', 'night']) {
      await tools.setWeather(weather);
      api.setTime(42);
      await window.captureCensusBuffers('V2-' + weather, weather);
      const d = api.getDiagnostics(false);
      rows.push({
        weather,
        preset: d.preset,
        time: d.time,
        errors: d.errors,
      });
    }
    return rows;
  });
  await writeFile(
    path.join(out, 'close-cases.json'),
    JSON.stringify({ sha256, bundle: script, url: url.href, controls }, null, 2),
  );
  console.log(controls);
} finally {
  await browser.close();
}
