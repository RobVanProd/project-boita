import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const [base, root, ...options] = process.argv.slice(2);
const subset = options.filter(value => value !== '--station');
const station = options.includes('--station')
    ? JSON.parse(await readFile(new URL('../transport/station-replay.json', import.meta.url), 'utf8'))
    : null;
if (!root || !['localhost', '127.0.0.1'].includes(new URL(base).hostname))
    throw Error('Supply localhost study URL and output directory.');
const settings = { dry: [0, ''], wet: [.85, ''], asphalt: [.85, 'asphalt'], paint: [.85, 'paint'], soil: [.85, 'soil'], vegetation: [.85, 'vegetation'], ponded: [.85, 'ponded'] };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
    const context = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(base + '/?quality=high&preset=V2&weather=wet&hideUI=1&transportFixture=1&time=42&freeze=1');
    await page.waitForFunction(() => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false, null, { timeout: 180000 });
    const provenance = await page.evaluate(station => {
        const a = window.__BIOTA_TRANSPORT__;
        if (!a)
            throw Error(document.querySelector('#unsupported-message')?.textContent);
        a.stopLoop();
        if (station) {
            a.camera.position.fromArray(station.eyeStart);
            a.camera.lookAt(...station.targetStart);
            a.camera.fov = station.fov;
            a.camera.near = station.near;
            a.camera.far = station.far;
            a.camera.updateProjectionMatrix();
            a.camera.updateMatrixWorld(true);
        }
        const materials = new Set();
        a.scene.traverse(object => {
            if (object.isMesh) materials.add(object.material);
        });
        return {
            cameraWorld: a.camera.matrixWorld.toArray(),
            projection: a.camera.projectionMatrix.toArray(),
            renderer: a.renderer.backend.isWebGPUBackend ? 'webgpu' : 'other',
            sky: a.atmosphere.state.weather,
            wind: a.atmosphere.state.wind,
            time: a.atmosphere.state.time,
            exposure: a.renderer.toneMappingExposure,
            materialCount: materials.size,
        };
    }, station);
    const urls = await page.locator('script[src]').evaluateAll(e => e.map(s => s.src));
    provenance.bundles = await Promise.all(urls.map(async (url) => ({ path: new URL(url).pathname, sha256: createHash('sha256').update(await (await context.request.get(url)).body()).digest('hex') })));
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, 'scene.json'), JSON.stringify(provenance, null, 2));
    for (const state of subset.length ? subset : Object.keys(settings)) {
        if (!settings[state])
            throw Error('Unknown state ' + state);
        const dir = path.join(root, state);
        await mkdir(dir, { recursive: true });
        await page.evaluate(async ([wet, off]) => {
            const a = window.__BIOTA_TRANSPORT__;
            a.setStudyMoisture(wet, off);
            for (let i = 0; i < 20; i++) {
                a.pipeline.render();
                await a.renderer.backend.device.queue.onSubmittedWorkDone();
            }
        }, settings[state]);
        await page.locator('#world').screenshot({ path: path.join(dir, 'display.png') });
        for (const name of ['wet-masks', 'roughness', 'normals', 'reflections', 'albedo', 'beauty-opaque']) {
            const data = await page.evaluate(async (name) => {
                const a = window.__BIOTA_TRANSPORT__;
                const { data, width, height } = await a.captureLinear(name);
                if (width !== 640 || height !== 360 || !data.every(Number.isFinite))
                    throw Error('Unexpected raster ' + [width, height]);
                const blob = await new Response(new Blob([data.buffer]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
                return await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onerror = () => reject(reader.error);
                    reader.onload = () => resolve(reader.result.split(',')[1]);
                    reader.readAsDataURL(blob);
                });
            }, name);
            await writeFile(path.join(dir, name + '.f32.gz'), Buffer.from(data, 'base64'));
        }
        console.log('Captured', state);
    }
    if (errors.length)
        throw Error(errors.join('\n').slice(0, 1800));
}
finally {
    await browser.close();
}
