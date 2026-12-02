/** Photograph the exact historic three camera distances with authored and neutral wood. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const [base, out] = process.argv.slice(2);
if (!base || !out || !['localhost', '127.0.0.1'].includes(new URL(base).hostname))
  throw Error('Local oak-study URL and output directory required');
const poses = JSON.parse(await readFile(new URL('./oak-scaffold-views.json', import.meta.url), 'utf8'));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const light of ['front', 'back', 'overcast']) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const url = new URL(base);
    url.search = new URLSearchParams({
      weather: light === 'overcast' ? 'overcast' : 'noon',
      quality: 'high',
      time: '42',
      preset: 'V2',
      transportFixture: '1',
      freeze: '1',
      hideUI: '1',
    });
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
      null,
      { timeout: 150000 },
    );
    const script = await page.locator('script[src]').first().getAttribute('src');
    const bundle = createHash('sha256')
      .update(await (await page.request.get(new URL(script, url).href)).body())
      .digest('hex');
    const witness = await page.evaluate(async () => {
      const api = window.__BIOTA_TRANSPORT__,
        study = await window.__OAK_OPEN__(),
        d = window.__BIOTA__.getDiagnostics(false);
      if (d.backend !== 'webgpu' || /software|swiftshader|llvmpipe/i.test(JSON.stringify(d.adapter)))
        throw Error('Native GPU required');
      window.__study = study;
      const g = study.wood.geometry,
        m = study.wood.material;
      return {
        adapter: d.adapter,
        weather: d.weather,
        seed: d.seed,
        time: api.atmosphere.state.time,
        wind: api.atmosphere.state.wind,
        sun: api.atmosphere.state.sunDirection.toArray(),
        exposure: api.renderer.toneMappingExposure,
        woodTriangles: g.index.count / 3,
        leafTriangles: study.leaves.geometry.index.count / 3,
        barkMaps: [m.map?.image?.width, m.normalMap?.image?.width, m.roughnessMap?.image?.width],
        source: d.commit,
      };
    });
    const reports = [];
    for (const scale of ['close', 'mid', 'crown'])
      for (const material of ['authored', 'neutral']) {
        const shot = await page.evaluate(
          async ({ pose, scale, light, material }) => {
            const s = window.__study,
              a = window.__BIOTA_TRANSPORT__,
              c = a.camera;
            s.materials(material);
            s.setCamera(light, scale);
            c.position.fromArray(pose.eye);
            c.lookAt(...pose.target);
            c.fov = pose.fov;
            c.updateProjectionMatrix();
            c.updateMatrixWorld(true);
            a.pipeline.resetHistory();
            for (let i = 0; i < 48; i++) {
              await new Promise(requestAnimationFrame);
              a.pipeline.render();
            }
            const cv = a.renderer.domElement;
            if (cv.width !== 1920 || cv.height !== 1080) throw Error('Unexpected render dimensions');
            return {
              b64: cv.toDataURL('image/jpeg', 0.96).split(',')[1],
              camera: c.matrixWorld.toArray(),
              projection: c.projectionMatrix.toArray(),
            };
          },
          { pose: poses[light][scale], scale, light, material },
        );
        const id = light + '-' + scale + '-' + material;
        await writeFile(path.join(out, id + '.jpg'), Buffer.from(shot.b64, 'base64'));
        reports.push({ id, camera: shot.camera, projection: shot.projection });
      }
    if (errors.length) throw Error(errors.join('\n'));
    await writeFile(
      path.join(out, light + '.json'),
      JSON.stringify({ ...witness, bundle, reports }, null, 2) + '\n',
    );
    console.log(light, 'rendered', witness.woodTriangles, witness.barkMaps, bundle);
    await page.close();
  }
} finally {
  await browser.close();
}
