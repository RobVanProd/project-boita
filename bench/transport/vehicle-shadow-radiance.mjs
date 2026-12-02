// Capture the existing, uncut V2 street and real reflection donors before temporal AA.
// Run against independently frozen builds. Each invocation starts a clean browser.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [base, expectedHash, output, ...requested] = process.argv.slice(2);
if (!base || !/^[0-9a-f]{64}$/.test(expectedHash) || !output) {
  throw Error('Usage: node bench/transport/vehicle-shadow-radiance.mjs URL SHA256 OUT [wet noon night]');
}
const url = new URL(base);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw Error('Loopback build required');
const weatherList = requested.length ? requested : ['wet', 'noon', 'night'];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const weather of weatherList) {
    if (!['noon', 'night', 'wet'].includes(weather)) throw Error('Unknown capture weather ' + weather);
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const folder = path.join(output, weather);
    await mkdir(folder, { recursive: true });
    await page.exposeBinding('saveRadiance', async (_, encoded) => {
      await writeFile(path.join(folder, 'composite-rgba.f32.gz'), Buffer.from(encoded, 'base64'));
    });
    url.search = new URLSearchParams({
      quality: 'high',
      preset: 'V2',
      hideUI: '1',
      weather,
      time: '42',
      freeze: '1',
      transportFixture: '1',
    });
    try {
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
        null,
        { timeout: 240000 },
      );
      const script = await page.locator('script[src]').first().getAttribute('src');
      const response = await page.request.get(new URL(script, url).href);
      const hash = createHash('sha256')
        .update(await response.body())
        .digest('hex');
      if (!response.ok() || hash !== expectedHash) throw Error('Unexpected bundle ' + hash);
      const result = await page.evaluate(async (expectedWeather) => {
        const api = window.__BIOTA_TRANSPORT__,
          app = window.__BIOTA__;
        if (!api) throw Error('Missing hardware transport hook');
        api.stopLoop();
        app.setTime(42);
        // Rebuild the unjittered native projection. No scene contents are hidden or reparented.
        api.camera.clearViewOffset();
        api.camera.updateProjectionMatrix();
        api.camera.updateMatrixWorld(true);
        const camera = {
          world: api.camera.matrixWorld.toArray(),
          projection: api.camera.projectionMatrix.toArray(),
        };
        const donors = [...api.trafficReflections.actual.keys()]
          .map((o) => {
            const parts = [];
            for (let p = o; p && p !== api.scene; p = p.parent) parts.unshift(p.name || p.type);
            if (/shadow|underbody.contact|contact.occlusion/i.test(o.name) || o.material.colorWrite === false)
              throw Error('Invalid reflection donor ' + o.name);
            return [
              parts.join('/'),
              o.material.name,
              o.geometry.attributes.position.count,
              o.geometry.index?.count ?? 0,
            ];
          })
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        if (!donors.length) throw Error('Missing original traffic reflection donors');
        const d = app.getDiagnostics(false);
        if (
          !d.ready ||
          d.backend !== 'webgpu' ||
          !d.frozen ||
          d.time !== 42 ||
          d.quality !== 'high' ||
          d.preset !== 'V2' ||
          d.weather !== expectedWeather ||
          [...d.assetErrors, ...d.geometryErrors, ...d.errors].length
        ) {
          throw Error(
            'Unexpected state ' +
              JSON.stringify([d.backend, d.time, d.weather, d.errors, d.assetErrors, d.geometryErrors]),
          );
        }
        // Inspect the second complete phase cycle, so lazy initialization cannot affect the compared result.
        await api.captureCompositeLinear();
        const { data, ...meta } = await api.captureCompositeLinear();
        if (
          meta.width !== 1920 ||
          meta.height !== 1080 ||
          meta.samples !== 12 ||
          meta.space !== 'linear-sRGB' ||
          meta.rowOrder !== 'top-down' ||
          data.length !== 1920 * 1080 * 4 ||
          !data.every(Number.isFinite) ||
          !data.some((v, i) => i % 4 !== 3 && v > 0.02)
        )
          throw Error('Invalid scene-linear capture');
        const compressed = await new Response(
          new Blob([data.buffer]).stream().pipeThrough(new CompressionStream('gzip')),
        ).arrayBuffer();
        const bytes = new Uint8Array(compressed),
          parts = [];
        for (let i = 0; i < bytes.length; i += 24576)
          parts.push(String.fromCharCode(...bytes.subarray(i, i + 24576)));
        await window.saveRadiance(btoa(parts.join('')));
        return {
          camera,
          donors,
          ...meta,
          adapter: d.adapter,
          weather: d.weather,
          time: d.time,
          preset: d.preset,
          seed: d.seed,
          scene: api.scene.children.map((c) => c.name),
        };
      }, weather);
      if (errors.length) throw Error(errors.join('\n'));
      await writeFile(
        path.join(folder, 'metadata.json'),
        JSON.stringify({ ...result, bundle: script, sha256: hash, url: url.href }, null, 2),
      );
      console.log('Captured', weather, hash);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
