import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [baseUrl, directory, expectedBundle, expectedRelease] = process.argv.slice(2);
const url = new URL(baseUrl);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !directory ||
    !/^[0-9a-f]{64}$/.test(expectedBundle ?? '') || !/^[0-9a-f]{40}$/.test(expectedRelease ?? ''))
  throw Error('Supply an ordinary loopback preview, unused output directory, module SHA-256 and source commit.');
url.search = new URLSearchParams({ quality:'high', preset:'V5', weather:'noon', time:'42', freeze:'1', hideUI:'1' });
await mkdir(directory);
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] });
const hash = value => createHash('sha256').update(value).digest('hex');
try {
  const page = await browser.newPage({ viewport: { width:1920, height:1080 }, deviceScaleFactor:1 });
  const responses = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => {
    if (/\/assets\/index-[^/]+\.js$/.test(response.url())) responses.push(response);
  });
  await page.bringToFront();
  await page.goto(url.href, { waitUntil:'domcontentloaded', timeout:90000 });
  await page.waitForFunction(() => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false, null, { timeout:150000 });
  if (responses.length !== 1 || !responses[0].ok()) throw Error('Expected one ordinary entry');
  const bundle = hash(await responses[0].body());
  if (bundle !== expectedBundle) throw Error('Wrong served source: ' + bundle);
  const frames = [];
  for (const [label, time, expectedKmh] of [['straight',42,26], ['turn',7,10], ['return',42,26]]) {
    const d = await page.evaluate(async time => {
      window.__BIOTA__.setTime(time);
      for (let i=0; i<32; i++) await new Promise(requestAnimationFrame);
      return window.__BIOTA__.getDiagnostics(false);
    }, time);
    const fleet = d.assets.filter(asset => asset.id.startsWith('city-sample-city-'));
    const fullHD = value => value.width === 1920 && value.height === 1080;
    if (!d.ready || d.time !== time || d.commit !== expectedRelease || d.sourceDirty !== false
        || d.backend !== 'webgpu' || d.adapter?.architecture !== 'rdna-3' || d.adapter?.vendor !== 'amd'
        || d.quality !== 'high' || d.preset !== 'V5' || d.weather !== 'noon'
        || !fullHD(d.internalResolution) || !fullHD(d.outputResolution) || errors.length
        || d.errors.length || d.assetErrors.length || d.geometryErrors.length
        || fleet.length !== 5 || fleet.reduce((count, asset) => count + asset.count, 0) !== 10)
      throw Error('Unexpected scene ' + JSON.stringify({ errors, d }));
    const pixels = await page.locator('#world').screenshot({ path:directory+'/'+label+'.png', timeout:20000 });
    frames.push({ label, time, expectedKmh, sha256:hash(pixels) });
  }
  const result = { url:url.href, release:expectedRelease, bundle, frames, errors };
  await writeFile(directory+'/native.json', JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
