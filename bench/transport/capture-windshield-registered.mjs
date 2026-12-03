import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { installGPUTimestamps } from './world-timestamps.mjs';
const [base, root, startArg, endArg] = process.argv.slice(2),
  start = Number(startArg ?? 0);
const readiness = startArg === 'readiness';
const poseControl = startArg === 'driver';
const url = new URL(base),
  method = url.searchParams.get('windshieldReflections') ?? 'ordinary';
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw Error('Use a local immutable fixture build');
url.search = new URLSearchParams({
  preset: readiness ? 'V1' : 'V7',
  windshieldPreparation: url.searchParams.get('windshieldPreparation') ?? 'on',
  quality: 'high',
  weather: 'noon',
  time: '42',
  freeze: '1',
  hideUI: '1',
  transportFixture: '1',
  ...(method === 'ordinary' ? {} : { windshieldReflections: method }),
});
const reg = await readFile(new URL('./windshield-registration.json', import.meta.url));
const registrationHash = createHash('sha256').update(reg).digest('hex'),
  recipe = JSON.parse(reg);
const [width, height] = recipe.nativeViewport;
await mkdir(root, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  page.on('console', (e) => {
    if (e.type() === 'error' && !e.text().includes('net::ERR_')) {
      console.error(e.text().slice(0, 1200));
      errors.push(e.text());
    }
  });
  await page.addInitScript(installGPUTimestamps);
  if (process.env.BIOTA_SHADER_ERRORS === '1')
    await page.addInitScript(() => {
      for (const name of ['createBindGroupLayout', 'createPipelineLayout', 'createShaderModule']) {
        const orig = GPUDevice.prototype[name];
        GPUDevice.prototype[name] = function (desc) {
          this.pushErrorScope('validation');
          const item = orig.call(this, desc);
          void this.popErrorScope().then((err) => {
            if (err) console.error(name, desc.label ?? '', err.message);
          });
          if (name === 'createShaderModule')
            void item.getCompilationInfo().then((info) => {
              for (const m of info.messages.filter((q) => q.type === 'error'))
                console.error('WGSL', m.lineNum, m.message);
            });
          return item;
        };
      }
    });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  await page.waitForFunction(
    () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
    null,
    { timeout: 180000 },
  );
  if (!(await page.evaluate(() => window.__BIOTA__?.ready)))
    throw Error(await page.locator('#unsupported').innerText());
  const info = await page.evaluate(() => {
    window.optics = window.__registeredWindshield();
    const d = window.__BIOTA__.getDiagnostics(false);
    return {
      ...window.optics.info,
      total: window.optics.specs.length,
      backend: d.backend,
      activeSource: window.__BIOTA_TRANSPORT__.windshieldReflections?.rays
        ? 'curved rays'
        : 'projected depth',
      adapter: d.adapter,
      revision: d.commit,
      sourceDirty: d.sourceDirty,
    };
  });
  if (info.backend !== 'webgpu' || /swiftshader|llvmpipe|warp/i.test(JSON.stringify(info.adapter)))
    throw Error('Native WebGPU adapter required');
  const path = await page.locator('script[src]').first().getAttribute('src');
  info.bundle = createHash('sha256')
    .update(await (await page.request.get(new URL(path, url).href)).body())
    .digest('hex');
  console.log(JSON.stringify(info));
  await writeFile(root + '/capture.json', JSON.stringify({ info, method, registrationHash }, null, 2));
  if (startArg === 'shading-cost') {
    const measurements = await page.evaluate(async () => {
      const trials = [];
      for (let i = 0; i < 3; i++) trials.push(await window.optics.timing());
      return {trials, card: await window.optics.diffuseCard()};
    });
    await writeFile(root + '/shading-cost.json', JSON.stringify(measurements));
    if (errors.length) throw Error(errors.join('\n'));
  }
  if (startArg === 'diffuse-card') {
    const result = await page.evaluate(() => window.optics.diffuseCard());
    await writeFile(root + '/diffuse-card.json', JSON.stringify(result, null, 2));
    console.log('Matched linear gray-card samples', result.samples.length);
    if (errors.length) throw Error(errors.join('\n'));
  }
  if (poseControl) {
    const rows = await page.evaluate(() => window.optics.armUpdates());
    const timing = await page.evaluate(() => window.optics.timing(true));
    await writeFile(root + '/posed-driver.json', JSON.stringify({ rows, timing }));
    for (const row of rows)
      console.log(row.spec.armAcross, row.groups, row.pixels.filter((p) => p[6] === 'posed-driver').length);
    if (errors.length) throw Error(errors.join('\n'));
  }
  if (readiness) {
    const receipt = await page.evaluate(async () => {
      const entries = (name) =>
        performance
          .getEntriesByName(name)
          .map((e) => ({ ms: e.duration, start: e.startTime, detail: e.detail }));
      return {
        preparation: entries('biota-windshield-preparation'),
        firstDraw: entries('biota-first-draw'),
        initialStats: { ...window.__BIOTA_TRANSPORT__.windshieldReflections.rays.stats },
        exposure: await window.optics.firstExposure(),
        focus: document.hasFocus(),
        visibility: document.visibilityState,
      };
    });
    if (errors.length) throw Error(errors.join('\n'));
    await writeFile(root + '/readiness.json', JSON.stringify(receipt, null, 2));
    console.log(JSON.stringify(receipt));
  }
  for (
    let i = start;
    i < Math.min(info.total - recipe.firstRenderSweep.donorOffsets.length, Number(endArg ?? info.total));
    i++
  ) {
    const row = await page.evaluate(
      (i) => window.optics.one(i, [0, 1, 2, 3, 5, 9, 12, 14, 16].includes(i)),
      i,
    );
    if (row.photos) {
      for (const [k, b64] of Object.entries(row.photos))
        await writeFile(root + '/' + i + '-' + k + '.jpg', Buffer.from(b64, 'base64'));
      delete row.photos;
    }
    await writeFile(root + '/' + i + '.json', JSON.stringify(row));
    console.log(i, row.spec.rig, row.groups, row.stats);
    if (errors.length) throw Error(errors.join('\n').slice(0, 1600));
  }
  if (
    !readiness &&
    !poseControl &&
    Number.isFinite(start) &&
    Number(endArg ?? info.total) > info.total - recipe.firstRenderSweep.donorOffsets.length
  ) {
    for (const { id, row } of await page.evaluate(() => window.optics.firstUpdates())) {
      await writeFile(root + '/' + id + '.json', JSON.stringify(row));
      console.log(id, 'first', row.groups);
    }
    const timing = await page.evaluate(() => window.optics.timing());
    await writeFile(root + '/timing.json', JSON.stringify(timing));
    if (errors.length) throw Error(errors.join('\n').slice(0, 1600));
  }
} finally {
  await browser.close();
}
