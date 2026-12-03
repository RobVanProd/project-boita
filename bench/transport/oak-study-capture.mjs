import { chromium } from 'playwright';
import { appendFile, mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const [base, out, kind, ...requested] = process.argv.slice(2);
if (
  !out ||
  !['data', 'lighting', 'motion', 'orbit', 'crown-motion'].includes(kind) ||
  !['localhost', '127.0.0.1'].includes(new URL(base).hostname)
)
  throw Error('Use OAK_STUDY_URL OUTPUT data|lighting|motion|orbit|crown-motion [back front overcast]');
const cases = requested.length
  ? requested
  : ['orbit','crown-motion'].includes(kind)
    ? ['back']
    : ['back', 'front', 'overcast'];
if (
  cases.some((c) => !['back', 'front', 'overcast'].includes(c)) ||
  (['orbit','crown-motion'].includes(kind) && cases.some((c) => c !== 'back'))
)
  throw Error('Unknown light or orbit path');
const quantitative = kind === 'data' || kind === 'lighting';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const lighting of cases) {
    const weather = lighting === 'overcast' ? 'overcast' : 'noon',
      dir = path.resolve(out, lighting);
    await mkdir(dir, { recursive: true });
    const page = await browser.newPage({
      viewport: quantitative ? { width: 320, height: 180 } : { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const url = new URL(base);
    url.search = new URLSearchParams({
      quality: 'high',
      transportFixture: '1',
      freeze: '1',
      time: '42',
      preset: 'V2',
      hideUI: '1',
      ...(process.env.BIOTA_OAK_SHEET !== undefined ? {oakSheet:process.env.BIOTA_OAK_SHEET} : {}),
      ...(process.env.BIOTA_OAK_FOOTPRINT === "1" ? {oakFootprint:"1"} : {}),
      weather,
    });
    await page.exposeFunction('oakSave', async (name, encoded, first) => {
      if (!/^[\w.-]+$/.test(name)) throw Error('Unexpected filename');
      await (first ? writeFile : appendFile)(path.join(dir, name), Buffer.from(encoded, 'base64'));
    });
    await page.goto(url.href);
    await page.waitForFunction(
      () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
      null,
      { timeout: 180000 },
    );
    const js = await page.locator('script[src]').first().getAttribute('src');
    const bundle = createHash('sha256')
      .update(await (await page.request.get(new URL(js, url).href)).body())
      .digest('hex');
    const info = await page.evaluate(
      async ({ lighting, kind, quantitative, fittedMips }) => {
        const api = window.__BIOTA_TRANSPORT__,
          s = await window.__OAK_OPEN__();
        if(kind==='crown-motion')s.setSprigMipMode(fittedMips);
        const save = async (name, source) => {
          const blob = source instanceof Blob ? source : new Blob([source]);
          for (let i = 0; i < blob.size; i += 4194304) {
            const encoded = await new Promise((resolve) => {
              const r = new FileReader();
              r.onload = () => resolve(r.result.split(',')[1]);
              r.readAsDataURL(blob.slice(i, i + 4194304));
            });
            await window.oakSave(name, encoded, i === 0);
          }
        };
        const frame = async () => {
          await new Promise(requestAnimationFrame);
          api.pipeline.render();
        };
        const settle = async (n) => {
          for (let i = 0; i < n; i++) await frame();
        };
        const png = async (name) => {
          await save(
            name,
            await new Promise((r) => api.renderer.domElement.toBlob(r, 'image/png')),
          );
        };
        const snapshot = async (view, name) => {
          await api.captureLinear(view);
          const v = await api.captureLinear(view);
          if (!v.data.every(Number.isFinite)) throw Error('Nonfinite ' + name);
          await save(name + '.f32', v.data);
        };
        const nativeWidth = api.renderer.domElement.width,
          nativeHeight = api.renderer.domElement.height;
        if (
          nativeWidth !== (quantitative ? 320 : 1920) ||
          nativeHeight !== (quantitative ? 180 : 1080)
        )
          throw Error('Unexpected drawing buffer ' + nativeWidth + 'x' + nativeHeight);
        const paths = {};
        s.setCamera(lighting, 'mid');
        s.materials('authored');
        if (kind === 'lighting') {
          paths.mid = s.setCamera(lighting, 'mid');
          await s.export(save);
          api.pipeline.resetHistory();
          await settle(18);
          await snapshot('albedo', 'authored-albedo');
          await save('authored-ao-on.f32', (await api.captureCompositeLinear()).data);
          s.wood.visible = false;
          try { await snapshot('albedo', 'without-wood'); }
          finally { s.wood.visible = true; }
        } else if (kind === 'data') {
          await s.export(save);
          for (const scale of ['close', 'mid', 'crown']) {
            paths[scale] = s.setCamera(lighting, scale);
            api.pipeline.resetHistory();
            await settle(32);
            await png(scale + '.png');
          }
          for (const mode of ['authored', 'neutral', 'stock']) {
            s.setCamera(lighting, 'mid');
            s.materials(mode);
            await settle(16);
            for (const view of [
              'beauty-opaque',
              'albedo',
              'direct',
              'indirect',
              'normals',
              'roughness',
              'visibility',
            ])
              await snapshot(view, mode + '-' + view);
            await save(mode + '-ao-on.f32', (await api.captureCompositeLinear()).data);
            s.setAO(false);
            await save(mode + '-ao-off.f32', (await api.captureCompositeLinear()).data);
            s.setAO(true);
          }
          s.materials('authored');
          const remove = async (obj) => {
            obj.visible = false;
            try {
              await snapshot('albedo', 'without-' + (obj === s.wood ? 'wood' : 'leaves'));
            } finally {
              obj.visible = true;
            }
          };
          await remove(s.wood);
          await remove(s.leaves);
        } else if (kind === 'orbit' || kind === 'crown-motion') {
          const fps = 24,
            count = 120,
            width = nativeWidth,
            height = nativeHeight;
          const cfg = {
            codec: 'vp09.00.40.08',
            width,
            height,
            bitrate: 8500000,
            framerate: fps,
            latencyMode: 'realtime',
          };
          if (!(await VideoEncoder.isConfigSupported(cfg)).supported)
            throw Error('Native VP9 encoder not available');
          const chunks = [],
            poses = [];
          let encodeError;
          const encoder = new VideoEncoder({
            output: (chunk) => {
              const bytes = new Uint8Array(chunk.byteLength);
              chunk.copyTo(bytes);
              chunks.push({ bytes, pts: Math.round((chunk.timestamp * fps) / 1e6) });
            },
            error: (e) => {
              encodeError = e;
            },
          });
          encoder.configure(cfg);
          window.__OAK_CLOCK__(42);
          window.__OAK_CLOCK__(42);
          s.setCamera('back', 'mid', kind === 'crown-motion' ? 0 : -0.5);
          api.pipeline.resetHistory();
          await settle(64);
          const start = performance.now();
          for (let i = 0; i < count; i++) {
            const target = i / fps,
              wind = 42 + target,
              angle = kind === 'crown-motion' ? Math.max(0,target-2)*.2 : -.5+target*.2;
            window.__OAK_CLOCK__(wind);
            const pose = s.setCamera('back', 'mid', angle);
            await frame();
            const picture = new VideoFrame(api.renderer.domElement, {
              timestamp: Math.round((i * 1e6) / fps),
            });
            encoder.encode(picture, { keyFrame: i === 0 });
            picture.close();
            if (encoder.encodeQueueSize >= 3) await encoder.flush();
            poses.push({
              frame: i,
              time: target,
              wind,
              angle,
              elapsed: (performance.now() - start) / 1000,
              ...pose,
            });
          }
          await encoder.flush();
          encoder.close();
          if (encodeError) throw encodeError;
          if (chunks.length !== count || chunks.some((u, i) => u.pts !== i))
            throw Error('Native encoder dropped or reordered a pose');
          const head = new ArrayBuffer(32),
            dv = new DataView(head),
            four = (s) => new TextEncoder().encode(s);
          new Uint8Array(head).set(four('DKIF'));
          dv.setUint16(6, 32, true);
          new Uint8Array(head).set(four('VP90'), 8);
          dv.setUint16(12, width, true);
          dv.setUint16(14, height, true);
          dv.setUint32(16, fps, true);
          dv.setUint32(20, 1, true);
          dv.setUint32(24, count, true);
          const parts = [head];
          for (const c of chunks) {
            const prefix = new ArrayBuffer(12),
              v = new DataView(prefix);
            v.setUint32(0, c.bytes.length, true);
            v.setBigUint64(4, BigInt(c.pts), true);
            parts.push(prefix, c.bytes);
          }
          await save('orbit-exact.ivf', new Blob(parts));
          await save('orbit-exact-poses.json', JSON.stringify(poses));
        } else {
          for (const scale of ['close', 'mid', 'crown']) {
            s.materials('authored');
            paths[scale] = s.setCamera(lighting, scale);
            api.pipeline.resetHistory();
            await settle(64);
            await png(scale + '-hd.png');
          }
          if (lighting === 'back') {
            const fps = 24,
              count = 120,
              poses = [],
              stream = api.renderer.domElement.captureStream(0),
              track = stream.getVideoTracks()[0];
            const media = new MediaRecorder(stream, {
                mimeType: 'video/webm;codecs=vp9',
                videoBitsPerSecond: 10e6,
              }),
              parts = [];
            media.ondataavailable = (e) => parts.push(e.data);
            const done = new Promise((resolve) => {
              media.onstop = resolve;
            });
            let t0 = 0;
            const startAngle = -0.5;
            window.__OAK_CLOCK__(42);
            window.__OAK_CLOCK__(42);
            s.setCamera(lighting, 'mid', startAngle);
            api.pipeline.resetHistory();
            await settle(64);
            media.start();
            for (let i = 0; i < count; i++) {
              const target = i / fps,
                wind = 42 + target,
                angle = startAngle + target * 0.2;
              window.__OAK_CLOCK__(wind);
              const pose = s.setCamera(lighting, 'mid', angle);
              await frame();
              if (!i) t0 = performance.now();
              track.requestFrame();
              poses.push({
                frame: i,
                time: target,
                wind,
                angle,
                elapsed: (performance.now() - t0) / 1000,
                ...pose,
              });
              await new Promise((r) =>
                setTimeout(r, Math.max(0, t0 + (1000 * (i + 1)) / fps - performance.now())),
              );
            }
            media.stop();
            await done;
            track.stop();
            await save('orbit.webm', new Blob(parts));
            await save('orbit-poses.json', JSON.stringify(poses));
          }
        }
        return {
          kind,
          lighting,
          nativeWidth,
          nativeHeight,
          weather: api.atmosphere.state.weather,
          clock: 42,
          wind: api.atmosphere.state.wind,
          root: s.root,
          bounds: s.bounds,
          paths,
          blades: window.__OAK_STUDY__?.blades ?? null,
          backend: window.__BIOTA__.getDiagnostics().backend,
          exposure: api.renderer.toneMappingExposure,
        };
      },
      { kind, lighting, quantitative, fittedMips:process.env.BIOTA_OAK_SPRIG_MIP !== "raw" },
    );
    if (errors.length) throw Error(errors.join('\n').slice(0, 1800));
    info.bundle = bundle;
    info.source = url.href;
    if (quantitative) {
      const sceneFile = path.join(dir, 'scene.json'),
        pkg = JSON.parse(await readFile(sceneFile, 'utf8'));
      pkg.audit.bounds = info.bounds;
      if (info.blades === null && ['/oak-released/', '/oak-field-street/'].includes(url.pathname)) {
        pkg.audit.specimen = 'released-station-oak';
        if (!pkg.textures.some(t => t.source?.endsWith('/station-oak/sprigs.png'))) throw Error('Expected production spray atlas');
      }
      pkg.audit.selected = pkg.meshes.map((mesh, i) => ({
        name: mesh.name,
        triangles: pkg.audit.triangles[i],
      }));
      await writeFile(sceneFile, JSON.stringify(pkg));
    }
    await writeFile(path.join(dir, (quantitative ? 'data' : kind) + '.json'), JSON.stringify(info, null, 2));
    await page.close();
    console.log(kind, lighting, info.blades, bundle);
  }
} finally {
  await browser.close();
}
