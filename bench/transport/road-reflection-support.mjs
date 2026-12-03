import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const [base, output, mode] = process.argv.slice(2);
const release = mode === 'release';
if (!output || new URL(base).hostname !== '127.0.0.1') throw Error('Use a local Vite server');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const recipe = {
  station: { eye: [-32.86197500711776, 3.88, -15.8], target: [-31.222518711856036, 2.78, -21.9] },
  curb: { eye: [-32.86197500711776, 3.88, -15.8], target: [-30.62, 2.78, -22.38] },
};
const width = 1280, height = 720;
const cases = release ? { production: 2 } : { noDonor: -1, baseline: 0, taper: 1, wide: 2 };
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('favicon')) {
      errors.push(message.text());
      console.error(message.text().slice(0, 2000));
    }
  });
  const url = new URL('/?transportFixture=1&quality=high&hideUI=1&freeze=1&time=42&preset=V3&weather=wet', base);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__BIOTA__?.ready ||
    document.querySelector('#unsupported')?.hidden === false, null, { timeout: 170000 });
  const environment = await page.evaluate(release => {
    const scene = window.__BIOTA_TRANSPORT__;
    if (!scene?.trafficReflections || (!release && !scene.trafficReflections.supportStudy) ||
        (release && scene.trafficReflections.supportStudy)) throw Error('Unexpected reflection build');
    scene.stopLoop();
    window.__BIOTA__.setPreset('V2');
    window.__BIOTA__.setTime(42);
    const d = window.__BIOTA__.getDiagnostics(false);
    if (d.backend !== 'webgpu' || d.adapter.architecture !== 'rdna-3' || d.preset !== 'V2' ||
        (release && d.sourceDirty !== false)) {
      throw Error('Expected native High V2');
    }
    return { adapter: d.adapter, time: d.time, commit: d.commit, sourceDirty: d.sourceDirty, resolution: d.internalResolution };
  }, release);
  await page.exposeFunction('saveRoadLayer', async (view, filename, bytes) => {
    if (!/^\w+$/.test(view) || !/^\w+\.f32$/.test(filename)) throw Error('Invalid capture filename');
    await writeFile(path.join(output, view + '-' + filename), Buffer.from(bytes, 'base64'));
  });
  const runs = [];
  for (const [view, pose] of Object.entries(recipe)) {
    const registration = await page.evaluate(({ eye, target }) => {
      const a = window.__BIOTA_TRANSPORT__;
      const c = a.camera, o = a.controls;
      document.getElementById('show-ui').style.visibility = 'hidden';
      c.position.fromArray(eye);
      o.target.fromArray(target);
      o.minPolarAngle = 0;
      o.maxPolarAngle = Math.PI;
      o.minDistance = 0;
      o.maxDistance = Infinity;
      c.fov = 49;
      c.near = .1;
      c.far = 2400;
      c.lookAt(o.target);
      c.updateProjectionMatrix();
      o.update();
      c.updateMatrixWorld(true);
      return { camera: c.matrixWorld.toArray(), projection: c.projectionMatrix.toArray() };
    }, pose);
    for (const [label, mode] of Object.entries(cases)) {
      const receipt = await page.evaluate(async ({ view, label, mode, width, height }) => {
        const a = window.__BIOTA_TRANSPORT__;
        if (a.trafficReflections.supportStudy) a.trafficReflections.supportStudy.value = mode;
        const draw = () => new Promise(resolve => requestAnimationFrame(() => { a.pipeline.render(); resolve(); }));
        for (let k = 0; k < 3; k++) await draw();
        a.pipeline.resetHistory();
        for (let k = 0; k < 36; k++) await draw();
        const { data, width: w, height: h } = await a.captureLinear('reflections');
        if (w !== width || h !== height || data.length !== width * height * 4 ||
            !data.every(Number.isFinite)) throw Error('Unexpected linear RGBA size or nonfinite output');
        const reader = new FileReader();
        const raw = await new Promise(resolve => {
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob([data]));
        });
        await window.saveRoadLayer(view, label + '.f32', raw);
        await draw();
        return { camera: a.camera.matrixWorld.toArray(), projection: a.camera.projectionMatrix.toArray(),
          wetness: a.atmosphere.state.wetness, sky: a.atmosphere.skyAsset.id };
      }, { view, label, mode, width, height });
      if (errors.length) throw Error(errors.join('\n').slice(0, 6000));
      if (JSON.stringify(receipt.camera) !== JSON.stringify(registration.camera) ||
          JSON.stringify(receipt.projection) !== JSON.stringify(registration.projection)) {
        throw Error('Camera drift for ' + view + '/' + label);
      }
      await page.screenshot({ path: path.join(output, view + '-' + label + '.png') });
      runs.push({ view, label, ...receipt });
      console.log('Captured ' + view + ' ' + label);
    }
  }
  await writeFile(path.join(output, 'receipt.json'), JSON.stringify({ environment, width, height, recipe, runs }, null, 2));
} finally {
  await browser.close();
}
