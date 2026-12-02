import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const [base, output, referenceOutput, expectedBundle] = process.argv.slice(2),
  dir = path.resolve(output);
await mkdir(referenceOutput, { recursive: true });
const refs = new Set([
  'V0-sunset',
  'V0-dusk',
  'V0-night',
  'V1-noon',
  'V2-noon',
  'V3-noon',
  'V4-noon',
  'V4-night',
  'V7-noon',
  'V7-sunset',
]);
await mkdir(dir, { recursive: true });
const hashBundle = async () => {
  const j = (await (await fetch(base)).text()).match(/src="(\/assets\/index-[^"]+\.js)"/)[1];
  const u = new URL(j, base);
  return {
    path: u.pathname,
    sha256: createHash('sha256')
      .update(Buffer.from(await (await fetch(u)).arrayBuffer()))
      .digest('hex'),
  };
};
const bundle = await hashBundle(),
  required = ['night', 'noon', 'sunset', 'dusk', 'overcast', 'wet'].flatMap((w) =>
    Array.from({ length: 8 }, (_, i) => ({ preset: 'V' + i, weather: w })),
  );
const requiredAssets = (process.env.BIOTA_REQUIRED_ASSETS ?? '').split(',').filter(Boolean);
async function hashRequiredAssets() {
  const hashes = {};
  for (const asset of requiredAssets) {
    const response = await fetch(new URL(asset, base));
    if (!response.ok) throw Error('Missing release asset ' + asset + ' (' + response.status + ')');
    hashes[asset] = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
  }
  return hashes;
}
if (expectedBundle !== bundle.sha256 && !bundle.path.endsWith(expectedBundle)) {
  throw Error('Wrong preview bundle ' + bundle.path + ' (' + bundle.sha256 + ')');
}
const summary = {
  started: new Date().toISOString(),
  status: 'INCOMPLETE',
  bundle,
  requested: required.length,
  assetResponses: {},
  assetSha256: await hashRequiredAssets(),
  records: [],
};
const save = () => writeFile(path.join(dir, 'matrix.json'), JSON.stringify(summary, null, 2));
await save();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const weather of [...new Set(required.map((c) => c.weather))]) {
    const ctx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const p = await ctx.newPage(),
      errors = [];
    const responses=new Set();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('response', (r) => {
      const url=new URL(r.url());
      if(r.ok() && requiredAssets.includes(url.pathname))responses.add(url.pathname);
      if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url());
    });
    p.on('requestfailed', (r) => errors.push(r.url() + ' ' + r.failure()?.errorText));
    try {
      await p.goto(base + '/?preset=V0&weather=' + weather + '&time=42&freeze=1&hideUI=1&quality=high');
      const served = await p.evaluate(() =>
        [...document.scripts].map((script) => script.getAttribute('src')).filter(Boolean),
      );
      if (!served.includes(bundle.path))
        throw Error('Bundle changed during matrix: ' + served.join(', '));
      await p.waitForFunction(
        () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
        null,
        { timeout: 120000 },
      );
      if (!(await p.evaluate(() => window.__BIOTA__?.ready)))
        throw Error(await p.locator('#unsupported-message').innerText());
      await p.locator('#show-ui').evaluate((e) => (e.style.visibility = 'hidden'));
      for (const { preset } of required.filter((c) => c.weather === weather)) {
        await p.evaluate((preset) => window.__BIOTA__.setPreset(preset), preset);
        // The first switch to the moving tour warms its camera-dependent pipelines.
        await p.waitForFunction(
          (id) => {
            const api = window.__BIOTA__;
            return api?.ready && api.getDiagnostics(false).preset === id;
          },
          preset,
          { timeout: 150000 },
        );
        await p.evaluate(async () => {
          for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
        });
        const d = await p.evaluate(() => window.__BIOTA__.getDiagnostics(false));
        const broken = [...d.errors, ...d.assetErrors, ...d.geometryErrors, ...errors];
        if (
          !d.ready ||
          broken.length ||
          !d.frozen ||
          d.time !== 42 ||
          d.preset !== preset ||
          d.weather !== weather ||
          d.quality !== 'high' ||
          d.backend !== 'webgpu' ||
          d.outputResolution.width !== 1920 ||
          d.internalResolution.width !== 1920 ||
          d.outputResolution.height !== 1080 ||
          d.internalResolution.height !== 1080
        )
          throw Error(
            JSON.stringify({
              preset,
              weather,
              ready: d.ready,
              broken,
              frozen: d.frozen,
              time: d.time,
              backend: d.backend,
            }),
          );
        const name = preset + '-' + weather;
        await p.screenshot({ path: path.join(dir, name + '.png') });
        const post = await p.evaluate(() => window.__BIOTA__.getDiagnostics(false));
        if (!post.ready || post.errors.length || errors.length)
          throw Error(
            'Failure during screenshot ' + name + ': ' + [...post.errors, ...errors].join(' | '),
          );
        await writeFile(
          path.join(dir, name + '.json'),
          JSON.stringify({ case: name, settleFrames: 12, errors, diagnostics: post }, null, 2),
        );
        if (refs.has(name)) {
          await p.evaluate(async () => {
            for (let i = 0; i < 52; i++) await new Promise(requestAnimationFrame);
          });
          await p.screenshot({ path: path.join(referenceOutput, name + '.png') });
          const ref = await p.evaluate(() => window.__BIOTA__.getDiagnostics(false));
          if (!ref.ready || ref.errors.length || errors.length)
            throw Error('Failure in 64-settle ' + name);
          await writeFile(
            path.join(referenceOutput, name + '.json'),
            JSON.stringify({ case: name, bundle, settleFrames: 64, errors, diagnostics: ref }, null, 2),
          );
        }
        summary.records.push({
          preset,
          weather,
          status: 'CAPTURED',
          backend: d.backend,
          adapter: d.adapter,
          settleFrames: 12,
        });
        await save();
        console.log(name);
      }
      for(const asset of requiredAssets)if(!responses.has(asset))throw Error('Required runtime asset missing '+weather+' '+asset);
      summary.assetResponses[weather]=[...responses].sort();
    } finally {
      await ctx.close();
    }
  }
  const end = await hashBundle();
  if (end.sha256 !== bundle.sha256) throw Error('Preview changed during matrix');
  if (JSON.stringify(await hashRequiredAssets()) !== JSON.stringify(summary.assetSha256)) throw Error('Required assets changed during matrix');
  summary.status = 'CAPTURED';
  summary.completed = new Date().toISOString();
} catch (error) {
  summary.status = 'FAILED';
  summary.failure = String(error);
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  await save();
}
