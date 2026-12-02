/** Hold the new street scaffold fixed and exchange only the station's production foliage. */
import { chromium } from 'playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const [base, before, out] = process.argv.slice(2);
if (!out || !['localhost', '127.0.0.1'].includes(new URL(base).hostname))
  throw Error('Expected local oak-scaffold build, baseline surroundings folder and output.');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const weather of ['noon', 'overcast']) {
    const ref = JSON.parse(await readFile(path.join(before, weather, 'capture.json'), 'utf8'));
    const dst = path.join(out, weather);
    await mkdir(dst, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }),
      errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));
    const url = new URL(base);
    url.search = new URLSearchParams({
      preset: 'V2',
      quality: 'high',
      transportFixture: '1',
      time: '42',
      freeze: '1',
      hideUI: '1',
      weather,
    });
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__BIOTA__?.ready, null, { timeout: 160000 });
    const script = await page.locator('script[src]').first().getAttribute('src'),
      bundle = createHash('sha256')
        .update(await (await page.request.get(new URL(script, url).href)).body())
        .digest('hex');
    const info = await page.evaluate(() => {
      const a = window.__BIOTA_TRANSPORT__,
        d = window.__BIOTA__.getDiagnostics(false);
      if (d.backend !== 'webgpu' || /swiftshader|software/i.test(JSON.stringify(d.adapter)))
        throw Error('Hardware WebGPU required');
      a.stopLoop();
      window.__BIOTA__.setTime(42);
      const leaves = a.scene.getObjectsByProperty('name', 'Coastal live oak: leaves');
      const m = leaves.find((o) => window.__OAK_GUIDES__(o.geometry) !== o.geometry);
      const distant = leaves.find((o) => o !== m && o.material !== m.material);
      const w = a.scene
        .getObjectsByProperty('name', 'Coastal live oak: wood')
        .find((o) => o.geometry.userData.scaffoldTriangles);
      if (!m || !distant || !w) throw Error('Station or painted control missing');
      const candidate = { g: m.geometry, mat: m.material },
        prior = { g: window.__OAK_GUIDES__(m.geometry), mat: distant.material };
      window.__photoMode = (mode) => {
        const set = mode === 'current' ? candidate : prior;
        m.geometry = set.g;
        m.material = set.mat;
        m.computeBoundingBox();
        m.computeBoundingSphere();
      };
      return {
        adapter: d.adapter,
        oldCardTriangles: prior.g.index.count / 3,
        foldedTriangles: candidate.g.index.count / 3,
        scaffoldTriangles: w.geometry.userData.scaffoldTriangles,
        woodTriangles: w.geometry.index.count / 3,
        sprigSource: candidate.mat.map.image.currentSrc,
        wind: a.atmosphere.state.wind,
        sun: a.atmosphere.state.sunDirection.toArray(),
        exposure: a.renderer.toneMappingExposure,
        time: a.atmosphere.state.time,
      };
    });
    const records = {};
    for (const [view, { pose, world, projection }] of Object.entries(ref.records)) {
      for (const mode of ['painted-control', 'current']) {
        const row = await page.evaluate(
          async ({ pose, mode }) => {
            const a = window.__BIOTA_TRANSPORT__,
              c = a.camera;
            window.__photoMode(mode);
            c.position.fromArray(pose.eye);
            c.lookAt(...pose.target);
            c.fov = pose.fov;
            c.updateProjectionMatrix();
            c.updateMatrixWorld(true);
            a.pipeline.resetHistory();
            for (let i = 0; i < 64; i++) {
              await new Promise(requestAnimationFrame);
              a.pipeline.render();
            }
            return {
              world: c.matrixWorld.toArray(),
              projection: c.projectionMatrix.toArray(),
              frame: a.renderer.domElement.toDataURL('image/jpeg', 0.96).split(',')[1],
            };
          },
          { pose, mode },
        );
        if (
          JSON.stringify(row.world) !== JSON.stringify(world) ||
          JSON.stringify(row.projection) !== JSON.stringify(projection)
        )
          throw Error('Street camera changed');
        const id = view + '-' + mode;
        await writeFile(path.join(dst, id + '.jpg'), Buffer.from(row.frame, 'base64'));
        records[id] = { world, projection, pose };
      }
    }
    if (errors.length) throw Error(errors.join('\n'));
    await writeFile(
      path.join(dst, 'capture.json'),
      JSON.stringify({ bundle, baseline: ref.sha256, weather, ...info, records }, null, 2) + '\n',
    );
    console.log(weather, 'street controls complete', info.foldedTriangles, info.woodTriangles);
    await page.close();
  }
} finally {
  await browser.close();
}
