import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { installGPUTimestamps } from './world-timestamps.mjs';

const [base, directory, digest, weather = 'wet', requestedPhase = 'both'] = process.argv.slice(2);
if (!base || !directory || !/^[a-f0-9]{64}$/i.test(digest))
  throw Error(
    'Usage: node bench/transport/sustained-world.mjs PUBLIC_URL OUTPUT_DIR EXACT_BUNDLE_SHA [weather]',
  );
const root = new URL(base),
  out = path.resolve(directory),
  width = 1920,
  height = 1080;
if (!['127.0.0.1', 'localhost', '[::1]'].includes(root.hostname))
  throw Error('A local production preview URL is required.');
await mkdir(out, { recursive: true });
const save = (file, value) => writeFile(path.join(out, file), JSON.stringify(value, null, 2) + '\n');
const raf = (p, count) =>
  p.evaluate(
    (n) =>
      new Promise((r) => {
        function step() {
          if (--n) requestAnimationFrame(step);
          else r();
        }
        requestAnimationFrame(step);
      }),
    count,
  );
const stat = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b),
    q = (n) => s[Math.max(0, Math.ceil(n * s.length) - 1)];
  return {
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: s.at(-1),
    mean: xs.reduce((a, b) => a + b, 0) / xs.length,
  };
};
async function resetRoute(p) {
  await p.evaluate(() => {
    const a = window.__BIOTA__;
    a.freeze(true);
    a.setTime(42);
    a.setPreset('V6');
  });
  await p.waitForFunction(() => window.__BIOTA__?.ready, null, { timeout: 180000 });
  await raf(p, 32);
}
async function savePreparedView(p, when='final') {
  const wanted=process.env.BIOTA_HITCH_WITNESS;
  if((wanted==='1'?'final':wanted)!==when)return;
  await resetRoute(p);
  await raf(p, 32);
  const image = await p.locator('#world').evaluate(c => c.toDataURL('image/png'));
  await writeFile(path.join(out, 'prepared-V6-wet.png'), Buffer.from(image.split(',')[1], 'base64'));
}
async function run(instrumented) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    if (instrumented) await p.addInitScript(installGPUTimestamps);
    const url = new URL(root);
    url.search = new URLSearchParams({
      ...(root.searchParams.has('roadReflections')?{roadReflections:root.searchParams.get('roadReflections')}:{}),
      quality: 'high',
      hideUI: '1',
      preset: 'V6',
      weather,
      freeze: '1',
      time: '42',
    }).toString();
    await p.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForFunction(
      () => {
        if(window.__BIOTA__?.ready) {
          window.__tourReadyObserved=performance.now();
          return true;
        }
        return document.querySelector('#unsupported')?.hidden === false;
      },
      null,
      { timeout: 240000 },
    );
    const script = await p.locator('script[src]').first().getAttribute('src');
    const asset = new URL(script, url);
    const code = await p.request.get(asset.href),
      computed = createHash('sha256')
        .update(await code.body())
        .digest('hex');
    if (computed !== digest.toLowerCase()) throw Error('Unexpected production SHA ' + computed);
    const diagnostics = await p.evaluate(() => window.__BIOTA__.getDiagnostics(false));
    const loading = await p.evaluate(() => ({
      initialTourPreparationMs: performance.getEntriesByName('biota-tour-preparation').at(-1)?.duration ?? null,
      navigationToReadyObservedMs: window.__tourReadyObserved,
    }));
    if (
      !diagnostics.ready ||
      diagnostics.backend !== 'webgpu' ||
      /swiftshader|llvmpipe|software|warp/i.test(JSON.stringify(diagnostics.adapter)) ||
      diagnostics.outputResolution.width !== width ||
      diagnostics.outputResolution.height !== height ||
      diagnostics.internalResolution.width !== width ||
      diagnostics.internalResolution.height !== height ||
      diagnostics.quality !== 'high'
    )
      throw Error('Hardware/quality/resolution gate failed');
    await savePreparedView(p,'initial');
    if(requestedPhase==='loading'){
      await save('loading.json',{url:url.href,bundle:asset.pathname,sha256:computed,adapter:diagnostics.adapter,width,height,weather,loading,errors});
      if(errors.length) throw Error('Loading reported browser errors');
      await savePreparedView(p);
      return;
    }
    await p.evaluate(() => window.__BIOTA__.freeze(false));
    await p.waitForTimeout(11000);
    await resetRoute(p);
    const header = {
      url: url.href,
      bundle: asset.pathname,
      sha256: computed,
      adapter: diagnostics.adapter,
      width,
      height,
      weather,
      quality: 'high',
      warmupSeconds: 11,
      loading,
    };
    if (!instrumented) {
      const observed = await p.evaluate(async () => {
        const app = window.__BIOTA__;
        const longEntries = [];
        const observer = new PerformanceObserver((list) => longEntries.push(...list.getEntries()));
        const observedTypes = ['longtask', 'long-animation-frame'].filter((k) =>
          PerformanceObserver.supportedEntryTypes.includes(k),
        );
        if (observedTypes.length) observer.observe({ entryTypes: observedTypes });
        app.freeze(false);
        app.resetTelemetry();
        const start = performance.now();
        await new Promise((r) => {
          let first = -1;
          function step(now) {
            if (first < 0) first = now;
            if (now - first < 60030) requestAnimationFrame(step);
            else r();
          }
          requestAnimationFrame(step);
        });
        const end = performance.now();
        app.freeze(true);
        longEntries.push(...observer.takeRecords());
        observer.disconnect();
        const longTasks = longEntries.map((e) => ({
          type: e.entryType,
          start: e.startTime - start,
          duration: e.duration,
          blocking: e.blockingDuration,
          scripts: e.scripts?.map((script) => ({
            invoker: script.invoker,
            source: script.sourceURL,
            duration: script.duration,
          })),
        }));
        return { start, end, longTasks, diagnostics: app.getDiagnostics(true) };
      });
      const { telemetry } = observed.diagnostics,
        rows = telemetry.frames,
        first = rows[0].timestampMs;
      const spans = rows.map((s, i) => ({
        routeSeconds: (s.timestampMs - first) / 1000,
        interval: s.intervalMs,
        cpuUpdate: s.cpuUpdateMs,
        cpuSubmit: s.cpuSubmitMs,
        previousCpuUpdate: rows[i - 1]?.cpuUpdateMs ?? null,
        previousCpuSubmit: rows[i - 1]?.cpuSubmitMs ?? null,
      }));
      const phase = Array.from({ length: 12 }, (_, i) => {
        const chunk = spans.filter((s) => s.routeSeconds >= i * 5 && s.routeSeconds < (i + 1) * 5);
        return {
          startSecond: i * 5,
          frames: chunk.length,
          interval: stat(chunk.map((s) => s.interval)),
          submit: stat(chunk.map((s) => s.cpuSubmit)),
        };
      });
      if (
        telemetry.elapsedMs < 60000 ||
        telemetry.invalidSamples ||
        telemetry.droppedSamples ||
        errors.length ||
        observed.diagnostics.errors.length
      )
        throw Error('Invalid sustained application measurement.');
      const summary = {
        sampleCount: rows.length,
        elapsedMs: telemetry.elapsedMs,
        interval: telemetry.frameIntervalMs,
        update: telemetry.cpuUpdateMs,
        submit: telemetry.cpuSubmitMs,
        stallsOver100: spans.filter((x) => x.interval > 100).sort((a, b) => b.interval - a.interval),
        phase,
      };
      await save('sustained-runtime.json', { ...header, errors, summary, ...observed });
      await savePreparedView(p);
      console.log(
        'ORDINARY',
        JSON.stringify({
          samples: summary.sampleCount,
          interval: summary.interval,
          stalls: summary.stallsOver100.slice(0, 5),
        }),
      );
      return;
    }
    const observed = await p.evaluate(async () => {
      const app = window.__BIOTA__,
        queries = window.__worldTimes;
      app.freeze(false);
      const start = performance.now();
      const blocks = [];
      const raf = (n) =>
        new Promise((r) => {
          function step() {
            if (--n) requestAnimationFrame(step);
            else r();
          }
          requestAnimationFrame(step);
        });
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, Math.max(0, start + 4000 * i - performance.now())));
        queries.arm();
        await raf(16);
        const result = await queries.collect(12);
        blocks.push({ scheduledRouteSeconds: i * 4, ...result });
      }
      await new Promise((r) => setTimeout(r, Math.max(0, start + 60000 - performance.now())));
      app.freeze(true);
      return { start, end: performance.now(), blocks, diagnostics: app.getDiagnostics(false) };
    });
    if (errors.length || observed.diagnostics.errors.length) throw Error('Invalid GPU diagnostic.');
    const samples = observed.blocks.flatMap((b) =>
      b.frames.map((f) => ({ ...f, routeSecond: (f.raf - observed.start) / 1000 })),
    );
    const phase = observed.blocks.map((b) => ({
      at: b.scheduledRouteSeconds,
      frames: b.frames.length,
      p50Passes: stat(b.frames.map((x) => x.passCount)).p50,
      passMs: stat(b.frames.map((x) => x.passMs)),
      spanMs: stat(b.frames.map((x) => x.gpuSpanMs)),
    }));
    const summary = {
      sampleCount: samples.length,
      passMs: stat(samples.map((s) => s.passMs)),
      spanMs: stat(samples.map((s) => s.gpuSpanMs)),
      phase,
    };
    await save('sustained-gpu.json', { ...header, errors, summary, ...observed });
    console.log('GPU', JSON.stringify(summary));
  } finally {
    await browser.close();
  }
}
if (!['ordinary','gpu','both','loading'].includes(requestedPhase))throw Error('Unknown measurement phase '+requestedPhase);
if (requestedPhase!=='gpu')await run(false);
if (requestedPhase==='gpu'||requestedPhase==='both')await run(true);
