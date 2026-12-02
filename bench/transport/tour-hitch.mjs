// Observe the frame's real WebGPU submission without changing the tour camera or scene.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [base, expected, directory] = process.argv.slice(2);
const url = new URL(base);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^[0-9a-f]{64}$/.test(expected))
  throw Error('Expected loopback app, SHA-256, output folder');
url.search = new URLSearchParams({
  quality: 'high',
  preset: 'V6',
  weather: 'wet',
  time: '42',
  freeze: '1',
  hideUI: '1',
  transportFixture: '1',
});
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(
    () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
    null,
    { timeout: 240000 },
  );
  const src = await p.locator('script[src]').first().getAttribute('src');
  const response = await p.request.get(new URL(src, url).href);
  const sha256 = createHash('sha256')
    .update(await response.body())
    .digest('hex');
  if (sha256 !== expected) throw Error('Unexpected build ' + sha256);
  const data = await p.evaluate(
    async () => {
      const a = window.__BIOTA__,
        api = window.__BIOTA_TRANSPORT__,
        renderer = api.renderer,
        d = a.getDiagnostics(false);
      if (
        d.backend !== 'webgpu' ||
        d.outputResolution.width !== 1920 ||
        d.outputResolution.height !== 1080 ||
        !d.ready
      )
        throw Error('Hardware gate failed');
      let current = null,
        label = '',
        marked = false;
      const records = [],
        events = [],
        active = () => api.atmosphere.state.time - 42;
      const wrap = (obj, method, run) => {
        const original = obj[method];
        if (typeof original === 'function')
          obj[method] = function (...v) {
            return run.call(this, original, v);
          };
      };
      const labelFor = (o, g, m, scene) => {
        const parts = [];
        for (let p = o; p && p !== scene; p = p.parent) if (p.name) parts.unshift(p.name);
        return [
          parts.join('/'),
          m.name || m.type,
          g.index?.count ?? g.attributes.position?.count,
          scene.overrideMaterial ? 'shadow' : scene === api.scene ? 'beauty' : 'auxiliary',
        ].join('|');
      };
      const seen = new Set();
      wrap(renderer, 'renderObject', function (f, args) {
        if (!current) return f.apply(this, args);
        const [o, scene, , g, m] = args;
        const last = label;
        const started = performance.now();
        label = labelFor(o, g, m, scene);
        try {
          return f.apply(this, args);
        } finally {
          const elapsed = performance.now() - started;
          current.draws++;
          current.drawMs += elapsed;
          if (elapsed >= 1 || !seen.has(label))
            current.objects.push({ label, ms: elapsed, first: !seen.has(label) });
          seen.add(label);
          label = last;
        }
      });
      for (const [obj, methods] of [
        [
          GPUDevice.prototype,
          [
            'createShaderModule',
            'createRenderPipeline',
            'createRenderPipelineAsync',
            'createBindGroup',
            'createBuffer',
            'createTexture',
          ],
        ],
        [GPUQueue.prototype, ['writeBuffer', 'writeTexture', 'submit', 'copyExternalImageToTexture']],
        [GPUCommandEncoder.prototype, ['finish']],
      ]) {
        for (const method of methods)
          wrap(obj, method, function (f, args) {
            if (!current) return f.apply(this, args);
            const started = performance.now();
            try {
              return f.apply(this, args);
            } finally {
              const ms = performance.now() - started,
                slot = (current.native[method] ??= { count: 0, ms: 0, max: 0 });
              slot.count++;
              slot.ms += ms;
              slot.max = Math.max(slot.max, ms);
              if (
                ms >= 0.75 ||
                ['createRenderPipeline', 'createShaderModule', 'createRenderPipelineAsync'].includes(method)
              )
                current.objects.push({ label, method, ms, resource: args[0]?.label });
            }
          });
      }
      wrap(api.pipeline, 'render', function (f, args) {
        const t = active();
        if (t < 30.5 || t > 35.5) return f.apply(this, args);
        const begin = performance.now();
        current = { t, at: begin, draws: 0, drawMs: 0, native: {}, objects: [] };
        try {
          return f.apply(this, args);
        } finally {
          current.ms = performance.now() - begin;
          records.push(current);
          current = null;
        }
      });
      const observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          events.push({ start: e.startTime, duration: e.duration, type: e.entryType });
      });
      observer.observe({ entryTypes: ['longtask', 'long-animation-frame'] });
      a.setTime(42);
      a.setPreset('V6');
      a.freeze(false);
      a.resetTelemetry();
      await new Promise((done) => {
        const check = () => {
          if (active() > 35.6 && !marked) {
            marked = true;
            a.freeze(true);
            done();
          } else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      observer.disconnect();
      return { records, events, diagnostics: a.getDiagnostics(true) };
    },
  );
  await writeFile(
    path.join(directory, 'trace.json'),
    JSON.stringify({ src, sha256, url: url.href, ...data }),
  );
  console.log(
    data.records
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 4)
      .map((f) => [f.t, f.ms, f.objects.sort((a, b) => b.ms - a.ms).slice(0, 3)]),
  );
} finally {
  await browser.close();
}
