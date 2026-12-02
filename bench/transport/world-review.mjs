import { chromium } from 'playwright';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { installGPUTimestamps } from './world-timestamps.mjs';

const [buildDir, outDir, mode = 'stills', list = 'noon,sunset,overcast,wet', switches = ''] =
  process.argv.slice(2);
if (!buildDir || !outDir || !['stills', 'timing', 'motion', 'paired', 'sweep'].includes(mode))
  throw Error(
    'Usage: node bench/transport/world-review.mjs BUILD OUTPUT stills|timing|motion|paired|sweep WEATHERLIST [URL_PARAMETERS]',
  );
const width = Number(process.env.BIOTA_REVIEW_WIDTH ?? 1280),
  height = Number(process.env.BIOTA_REVIEW_HEIGHT ?? 720);
const roadMotion = process.env.BIOTA_MOTION_SEGMENT === 'road';
const shareWeatherSession = mode === 'sweep' ||
  (mode !== 'motion' && process.env.BIOTA_SHARED_WEATHER === '1');
const views = (process.env.BIOTA_REVIEW_VIEWS ?? 'V2,V4').split(',');
if (!(width > 0 && height > 0 && views.every((v) => v === 'V2' || v === 'V4')))
  throw Error('Invalid review resolution or views');
const builds = path.resolve(buildDir),
  out = path.resolve(outDir),
  html = await readFile(path.join(builds, 'index.html'), 'utf8');
const name = html.match(/<script[^>]+src=["']([^"']+\.js)["']/)?.[1];
if (!name) throw Error('Expected a production bundle.');
const hash = createHash('sha256')
  .update(await readFile(path.join(builds, name)))
  .digest('hex');
const assetState = {};
for (const rel of [
  'assets/lighting/coastal-irradiance.bin.gz',
  'assets/pbr/grass_004_diff_1k.jpg',
  'assets/vehicles/city-sample/manifest.json',
]) {
  try {
    const bytes = await readFile(path.join(builds, rel));
    assetState[rel] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
    if (rel.endsWith('/manifest.json')) {
      const models = JSON.parse(bytes).vehicles;
      for (const m of models) {
        const payload = await readFile(path.join(builds, 'assets/vehicles/city-sample', m.file));
        const digest = createHash('sha256').update(payload).digest('hex');
        if (digest !== m.sha256) throw Error('Vehicle payload does not match its manifest: ' + m.file);
        assetState[m.id] = { file: m.file, bytes: payload.length, sha256: digest };
      }
    }
  } catch (error) {
    if (error.code === 'ENOENT' && !assetState[rel]) assetState[rel] = null;
    else throw error;
  }
}
await mkdir(out, { recursive: true });
const mime = {
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1'),
      rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).slice(1),
      f = path.resolve(builds, rel);
    if (!f.startsWith(builds + path.sep)) throw Error();
    const data = await readFile(f);
    res.writeHead(200, {
      'Content-Type': mime[path.extname(f)] ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = 'http://127.0.0.1:' + server.address().port;
const frames = (p, n) =>
  p.evaluate(
    (count) =>
      new Promise((done) => {
        function step() {
          if (--count) requestAnimationFrame(step);
          else done();
        }
        requestAnimationFrame(step);
      }),
    n,
  );
try {
  const weathers = list.split(',');
  for (const group of shareWeatherSession ? [weathers] : weathers.map((w) => [w])) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      if (mode === 'timing' || mode === 'paired' || mode === 'sweep')
        await p.addInitScript(installGPUTimestamps);
      const params = new URLSearchParams(switches);
      params.set('preset', mode === 'motion' ? 'V6' : 'V2');
      params.set('freeze', '1');
      params.set('time', '42');
      params.set('quality', 'high');
      params.set('hideUI', '1');
      params.set('weather', group[0]);
      if (shareWeatherSession) params.set('transportFixture', '1');
      await p.goto(url + '/?' + params, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await p.waitForFunction(
        () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
        null,
        { timeout: 180000 },
      );
      if (!(await p.evaluate(() => window.__BIOTA__?.ready))) {
        const diagnostics = await p.evaluate(() => window.__BIOTA__?.getDiagnostics(false).errors ?? []);
        const messages = [...new Set([...diagnostics, ...errors, await p.locator('#unsupported-message').innerText()])];
        await writeFile(path.join(out, 'startup-errors.json'), JSON.stringify(messages, null, 2));
        throw Error('Application failed: ' + messages.join('\n').slice(0, 3500));
      }
      const check = async (samples = false) => {
        const d = await p.evaluate((n) => window.__BIOTA__.getDiagnostics(n), samples);
        if (
          !d.ready ||
          d.backend !== 'webgpu' ||
          /swiftshader|llvmpipe|software|warp/i.test(JSON.stringify(d.adapter)) ||
          d.errors.length ||
          errors.length ||
          d.outputResolution.width !== width ||
          d.outputResolution.height !== height
        )
          throw Error(
            'Invalid hardware run ' +
              JSON.stringify({
                ready: d.ready,
                backend: d.backend,
                adapter: d.adapter,
                errors: [...errors, ...d.errors],
                resolution: d.outputResolution,
              }).slice(0, 1300),
          );
        return d;
      };
      for (const weather of group) {
        if (weather !== group[0]) {
          await p.evaluate(async (w) => {
            await window.__BIOTA_TRANSPORT__.setWeather(w);
            window.__BIOTA__.setTime(42);
            window.__BIOTA__.setPreset('V2');
          }, weather);
        }
        params.set('weather', weather);
        const shots = [];
        if (mode !== 'motion') {
          for (const view of views) {
            if (view !== 'V2') await p.evaluate((v) => window.__BIOTA__.setPreset(v), view);
            await frames(p, 64);
            const d = await check();
            if (!d.frozen || d.time !== 42 || d.weather !== weather || d.preset !== view) {
              throw Error('Unexpected camera, simulation time, or sky when sampling ' + view + ' / ' + weather);
            }
            if (mode !== 'timing') {
              const file = view + '-' + weather + '.png';
              await p.screenshot({
                path: path.join(out, file),
                style: '#show-ui { visibility:hidden !important; }',
              });
              shots.push({
                file,
                view,
                time: d.time,
                framesSettled: 64,
                triangles: d.triangles,
                drawCalls: d.drawCalls,
                adapter: d.adapter,
                renderSettings: d.quality,
              });
            }
            if (mode !== 'stills') {
              // Timestamp readback and screenshot synchronization complete outside
              // the measured blocks. The world continues its settled frozen pose.
              await frames(p, 36);
              for (let block = 0; block < 4; block++) {
                await p.evaluate(() => window.__worldTimes.arm());
                await frames(p, 36);
                const g = await p.evaluate(() => window.__worldTimes.collect());
                shots.push({ view, block, ...g });
              }
            }
          }
        } else {
          await frames(p, 64);
          await check();
          const clip = await p.evaluate(async (road) => {
            const app = window.__BIOTA__;
            app.freeze(false);
            await new Promise((r) => setTimeout(r, road ? 4000 : 22500));
            const worldStart = app.getDiagnostics(false).time,
              start = performance.now(),
              media = document.getElementById('world').captureStream(30);
            const recorder = new MediaRecorder(media, {
              mimeType: 'video/webm;codecs=vp9',
              videoBitsPerSecond: 11000000,
            });
            const chunks = [];
            recorder.ondataavailable = (e) => {
              if (e.data.size) chunks.push(e.data);
            };
            const stopped = new Promise((r) => recorder.addEventListener('stop', r, { once: true }));
            recorder.start();
            app.resetTelemetry();
            await new Promise((r) => setTimeout(r, road ? 8000 : 14000));
            const captureEnd = performance.now(),
              worldEnd = app.getDiagnostics(false).time;
            recorder.stop();
            await stopped;
            app.freeze(true);
            media.getTracks().forEach((t) => t.stop());
            const data = await new Promise((r) => {
              const f = new FileReader();
              f.onload = () => r(f.result.split(',')[1]);
              f.readAsDataURL(new Blob(chunks));
            });
            return { data, wallTime: (captureEnd - start) / 1000, worldStart, worldEnd };
          }, roadMotion);
          await writeFile(
            path.join(out, (roadMotion ? 'road-' : 'V6-') + weather + '.webm'),
            Buffer.from(clip.data, 'base64'),
          );
          delete clip.data;
          shots.push({ ...clip, view: 'V6', telemetry: (await check(true)).telemetry });
        }
        const final = await check();
        await writeFile(
          path.join(out, mode + '-' + weather + '.json'),
          JSON.stringify(
            {
              hash,
              bundle: name,
              assetState,
              mode,
              weather,
              parameters: Object.fromEntries(params),
              width,
              height,
              adapter: final.adapter,
              features: final.features,
              errors,
              shots,
            },
            null,
            2,
          ),
        );
        console.log(mode, weather, hash.slice(0, 12), shots.length);
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise((r) => server.close(r));
}
