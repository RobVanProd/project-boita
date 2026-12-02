/** Compare the actual two wet-road reflection attachments at close range and during transit. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [origin, folder, expected, mode = 'traffic'] = process.argv.slice(2);
if (!['traffic', 'driver'].includes(mode)) throw Error('Use traffic or driver mode');
const url = new URL(origin);
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !folder || !/^[a-f0-9]{64}$/.test(expected)) {
  throw Error('Supply local release, output and expected module SHA-256');
}
url.search = new URLSearchParams({
  preset: 'V2',
  weather: 'wet',
  quality: 'high',
  time: '42',
  freeze: '1',
  hideUI: '1',
  transportFixture: '1',
});
const recipe = JSON.parse(await readFile(new URL('./station-replay.json', import.meta.url)));
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.bringToFront();
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => window.__BIOTA__?.ready || !document.querySelector('#unsupported')?.hidden,
    null,
    { timeout: 240000 },
  );
  const module = await page.locator('script[src]').first().getAttribute('src');
  const moduleSha = createHash('sha256')
    .update(await (await page.request.get(new URL(module, url).href)).body())
    .digest('hex');
  if (moduleSha !== expected) throw Error('Incorrect release');
  const info = await page.evaluate(async (recipe) => {
    const api = window.__BIOTA__,
      t = window.__BIOTA_TRANSPORT__,
      r = t.renderer,
      mirror = t.trafficReflections;
    const d = api.getDiagnostics(false);
    if (
      !api.ready ||
      !document.hasFocus() ||
      d.backend !== 'webgpu' ||
      d.adapter.architecture !== 'rdna-3' ||
      d.internalResolution.width !== 1920 ||
      d.internalResolution.height !== 1080 ||
      d.quality !== 'high'
    )
      throw Error('Native fleet unavailable');
    await t.stopLoop();
    const fleet = t.scene.getObjectByName('Coastal traffic and parked vehicles');
    const vehicles = fleet.children.filter((v) => v.userData.cityVehicleId);
    const pickup = vehicles.find((v) => v.userData.cityVehicleId === 'city-04');
    if (!pickup) throw Error('Private pickup required');
    t.camera.fov = recipe.fov;
    t.camera.near = recipe.near;
    t.camera.far = recipe.far;
    t.camera.updateProjectionMatrix();
    t.pipeline.temporal._jitterIndex = 0;
    t.pipeline.resetHistory();
    let sample = 0;
    const gi = t.pipeline.screenLight,
      originalGI = gi.updateBefore;
    gi.updateBefore = function (frame) {
      const frozen = Object.create(frame);
      frozen.frameId = sample;
      return originalGI.call(this, frozen);
    };
    const reset = t.pipeline.resetHistory;
    const clock = (time) => {
      t.pipeline.resetHistory = () => {};
      try {
        api.setTime(time);
      } finally {
        t.pipeline.resetHistory = reset;
      }
    };
    window.__mirrorStep = (i, offset, subset, capture) => {
      let time;
      if (typeof offset === 'number') {
        time = 46 + i / 30;
        clock(time);
        const target = pickup.position;
        t.camera.position.set(target.x + offset, target.y + 2.0, target.z - offset * 0.55);
        t.camera.lookAt(target.x, target.y + 0.9, target.z);
      } else {
        time = recipe.startTime + i / recipe.fps;
        const t0 = Math.max(0, (i - recipe.stationaryFrames + 1) / (recipe.frames - recipe.stationaryFrames)),
          u = t0 * t0 * (3 - 2 * t0);
        const lerp = (a, b) => a.map((v, j) => v + (b[j] - v) * u);
        t.camera.position.fromArray(lerp(recipe.eyeStart, recipe.eyeEnd));
        t.camera.lookAt(...lerp(recipe.targetStart, recipe.targetEnd));
      }
      t.camera.updateMatrixWorld(true);
      clock(time);
      mirror.setDonorSubset(subset ? pickup : null);
      t.pipeline.render();
      if (capture) window.__mirrorImage = r.domElement.toDataURL().split(',')[1];
      sample++;
      return {
        active: mirror.enable.value === 1,
        mirrorTime: mirror.lastTime,
        time,
        eye: t.camera.matrixWorld.toArray(),
        projection: t.camera.projectionMatrix.toArray(),
        fleet: vehicles.map((v) => [v.position.toArray(), v.quaternion.toArray()]),
        detail: t.fleetDetail(),
        subset: !!subset,
      };
    };
    window.__mirrorRead = async () => {
      const target = mirror.target;
      const rgba = async (index) => {
        const values = await r.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height, index);
        const stream = new Blob([values]).stream().pipeThrough(new CompressionStream('gzip'));
        return new Uint8Array(await new Response(stream).arrayBuffer()).toBase64();
      };
      return {
        width: target.width,
        height: target.height,
        radiance: await rgba(0),
        hit: await rgba(1),
        beauty: window.__mirrorImage,
      };
    };
    window.__driverMirror = (isolated) => {
      const source = [...mirror.actual.keys()].find((mesh) => mesh.isSkinnedMesh);
      if (!source) throw Error('Released skinned driver missing');
      const time = 46.3;
      clock(time);
      fleet.updateMatrixWorld(true);
      const center = source.position.clone().set(0, 0, 0),
        vertex = source.position.clone();
      const count = source.geometry.attributes.position.count;
      for (let i = 0; i < 64; i++)
        center.add(
          source
            .getVertexPosition(Math.floor((i * (count - 1)) / 63), vertex)
            .applyMatrix4(source.matrixWorld),
        );
      center.multiplyScalar(1 / 64);
      t.camera.position.set(center.x + 3, center.y + 1.1, center.z + 3);
      t.camera.lookAt(center.x, 2 * mirror.roadHeight - center.y, center.z);
      t.camera.updateMatrixWorld(true);
      clock(time);
      mirror.setDonorSubset(isolated ? source : null);
      t.pipeline.render();
      window.__mirrorImage = r.domElement.toDataURL().split(',')[1];
      return {
        time,
        eye: t.camera.matrixWorld.toArray(),
        projection: t.camera.projectionMatrix.toArray(),
        center: center.toArray(),
        isolated,
      };
    };
    window.__mirrorSkinWitness = () => {
      const rows = [];
      for (const [source, entry] of mirror.actual) {
        if (!source.isSkinnedMesh) continue;
        const donor = entry.shell;
        const count = source.geometry.attributes.position.count;
        let maxDistanceM = 0,
          maxBindPoseOffsetM = 0;
        const points = [];
        if (donor.isSkinnedMesh && donor.visible) {
          for (let i = 0; i < Math.min(17, count); i++) {
            const vertex = Math.floor((i * (count - 1)) / Math.min(16, Math.max(1, count - 1)));
            const local = source.getVertexPosition(vertex, source.position.clone());
            const rest = source.position
              .clone()
              .fromBufferAttribute(source.geometry.attributes.position, vertex);
            maxBindPoseOffsetM = Math.max(maxBindPoseOffsetM, local.distanceTo(rest));
            const a = local.applyMatrix4(source.matrixWorld);
            const b = donor.getVertexPosition(vertex, donor.position.clone()).applyMatrix4(donor.matrixWorld);
            maxDistanceM = Math.max(maxDistanceM, a.distanceTo(b));
            points.push(b.toArray());
          }
        }
        rows.push({
          name: source.name,
          donorType: donor.type,
          drawn: donor.visible,
          sharedSkeleton: donor.skeleton === source.skeleton,
          sameGeometry: donor.geometry === source.geometry,
          bundled: !!entry.bundle,
          maxDistanceM,
          maxBindPoseOffsetM,
          points,
        });
      }
      return rows;
    };
    return {
      adapter: d.adapter,
      commit: d.commit,
      assets: d.assets.filter((record) => record.id.startsWith('city-sample-city-')),
      detail: t.fleetDetail(),
      bundleCount: mirror.bundleOwners?.size ?? 0,
    };
  }, recipe);
  const records = [],
    skinSamples = [];
  const driverRecords = [];
  async function shot(label, state, target = records) {
    const { width, height, radiance, hit, beauty } = await page.evaluate(() => window.__mirrorRead());
    for (const [suffix, data] of [
      ['radiance.rgba16f.gz', radiance],
      ['hit.rgba16f.gz', hit],
      ['png', beauty],
    ]) {
      await writeFile(path.join(folder, label + '.' + suffix), Buffer.from(data, 'base64'));
    }
    target.push({ label, width, height, state });
    skinSamples.push({ label, rows: await page.evaluate(() => window.__mirrorSkinWitness()) });
  }
  for (let i = 0; i < recipe.frames; i++) {
    const sample = await page.evaluate(async (i) => {
      await new Promise(requestAnimationFrame);
      return window.__mirrorStep(i, undefined, false, [0, 44, 66, 83, 119].includes(i));
    }, i);
    if ([0, 44, 66, 83, 119].includes(i)) await shot('transit-' + i, sample);
  }
  for (const [i, offset, subset] of [
    [120, 30, false],
    [121, 6, false],
    [122, 4, true],
    [123, 4, false],
    [124, 27, false],
  ]) {
    const sample = await page.evaluate(
      ([i, offset, subset]) => window.__mirrorStep(i, offset, subset, true),
      [i, offset, subset],
    );
    await shot('pickup-' + i, sample);
  }
  if (mode === 'driver') {
    for (const isolated of [true, false]) {
      const state = await page.evaluate((isolated) => window.__driverMirror(isolated), isolated);
      await shot(isolated ? 'driver-isolated' : 'driver-whole', state, driverRecords);
    }
  }
  if (errors.length) throw Error(errors.join('\n'));
  await writeFile(
    path.join(folder, 'manifest.json'),
    JSON.stringify({ moduleSha, info, records, skinSamples, driverRecords }, null, 2) + '\n',
  );
} finally {
  await browser.close();
}
