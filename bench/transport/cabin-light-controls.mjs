/** Registered cabin component study. The initial poses use the application's live V5/V7 cameras. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { installGPUTimestamps } from './world-timestamps.mjs';

const [base, out, digest, study = 'components'] = process.argv.slice(2);
const url = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !out)
  throw Error('Use a local frozen release, OUTPUT and expected bundle SHA-256');
url.search = new URLSearchParams({
  preset: 'V5',
  weather: 'noon',
  time: '42',
  quality: 'high',
  freeze: '1',
  transportFixture: '1',
  hideUI: '1',
});
const crops = { V5: [350, 570, 680, 480], V7: [620, 390, 680, 480] };
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: false });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  const consoleErrors = [];
  page.on('console', (event) => {
    if (event.type() === 'error') consoleErrors.push(event.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  if (study === 'frozen') await page.addInitScript(installGPUTimestamps);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => window.__BIOTA__?.ready || !document.querySelector('#unsupported')?.hidden,
    null,
    { timeout: 180000 },
  );
  if (!(await page.evaluate(() => window.__BIOTA__?.ready))) {
    const message = await page.locator('#unsupported').innerText();
    await writeFile(
      path.join(out, 'startup-error.json'),
      JSON.stringify({ message, consoleErrors, errors }, null, 2),
    );
    throw Error(message);
  }
  const src = await page.locator('script[src]').first().getAttribute('src');
  const bundle = createHash('sha256')
    .update(await (await page.request.get(new URL(src, url).href)).body())
    .digest('hex');
  if (digest && bundle !== digest) throw Error('Unexpected bundle ' + bundle);
  const math = await build({
    stdin: {
      contents:
        "import { BufferGeometry, DoubleSide, Float32BufferAttribute, LinearFilter, Matrix3, Mesh, MeshBasicMaterial, Raycaster, Vector2, Vector3 } from 'three';import {acceleratedRaycast,MeshBVH,CENTER} from 'three-mesh-bvh';window.__cabinMath={acceleratedRaycast,MeshBVH,CENTER,BufferGeometry,DoubleSide,Float32BufferAttribute,LinearFilter,Matrix3,Mesh,MeshBasicMaterial,Raycaster,Vector2,Vector3};",
      resolveDir: process.cwd(),
    },
    format: 'iife',
    bundle: true,
    write: false,
    minify: true,
  });
  await page.addScriptTag({ content: math.outputFiles[0].text });
  const info = await page.evaluate(async (study) => {
    const a = window.__BIOTA_TRANSPORT__,
      app = window.__BIOTA__,
      d = app.getDiagnostics(false);
    if (
      d.backend !== 'webgpu' ||
      d.adapter?.architecture !== 'rdna-3' ||
      d.quality !== 'high' ||
      d.time !== 42
    )
      throw Error('Expected native frozen high noon');
    const poses = {};
    for (const preset of ['V5', 'V7']) {
      app.setPreset(preset);
      app.setTime(42);
      for (let i = 0; i < 18; i++) await new Promise(requestAnimationFrame);
      poses[preset] = a.camera.clone(false);
    }
    a.stopLoop();
    const hero = a.scene.getObjectByName('CarConcept-unbranded-licensed-hero');
    const groups = [[], [], []],
      records = new Map(),
      all = [],
      surfaces = [];
    hero.traverseVisible((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      all.push(o);
      const m = o.material,
        n = m.name,
        label = /driver-skin|driver-anatomical-skin|driver-hand-knuckles/i.test(n)
          ? 1
          : /driver-cotton-shirt|driver-ribbed|driver-sleeve/i.test(n)
            ? 2
            : /InteriorDash|InteriorSteeringDash|InteriorRubber|Gasket/i.test(o.name)
              ? 3
              : 0;
      if (!label) return;
      groups[label - 1].push(o);
      records.set(m, { label, color: m.color?.clone(), map: m.map, vertexColors: m.vertexColors });
      surfaces.push({
        mesh: o.name,
        material: n,
        kind: m.type,
        flat: m.flatShading,
        side: m.side,
        receive: o.receiveShadow,
        cast: o.castShadow,
      });
    });
    if (groups.some((g, i) => i < 2 && !g.length)) throw Error('Missing production skin/shirt');
    const affected = [...new Set(groups.flat())],
      casterState = all.map((o) => o.castShadow),
      receiveState = affected.map((o) => o.receiveShadow);
    const originals = affected.map((o) => o.material),
      matte = new Map();
    const shadows = a.atmosphere.csm.lights.map((l) => l.shadow);
    const shadowState = shadows.map((s) => ({
      bias: s.bias,
      normalBias: s.normalBias,
      radius: s.radius,
      size: s.mapSize.toArray(),
      span: [s.camera.right - s.camera.left, s.camera.top - s.camera.bottom],
      min: s.map.depthTexture.minFilter,
      mag: s.map.depthTexture.magFilter,
    }));
    function sampler(s, min, mag) {
      const t = s.map.depthTexture;
      if (t.minFilter !== min || t.magFilter !== mag) {
        t.minFilter = min;
        t.magFilter = mag;
        t.needsUpdate = true;
      }
    }
    function restore() {
      shadows.forEach((s, i) => {
        const original = shadowState[i];
        s.normalBias = original.normalBias;
        sampler(s, original.min, original.mag);
      });
      affected.forEach((o, i) => {
        o.material = originals[i];
        o.receiveShadow = receiveState[i];
      });
      all.forEach((o, i) => (o.castShadow = casterState[i]));
      for (const [m, k] of records) {
        if (m.color) m.color.copy(k.color);
        m.map = k.map;
        m.vertexColors = k.vertexColors;
        m.needsUpdate = true;
      }
      a.renderer.shadowMap.needsUpdate = true;
    }
    function override(mode) {
      restore();
      if (mode.startsWith('filter-linear')) {
        sampler(shadows[0], window.__cabinMath.LinearFilter, window.__cabinMath.LinearFilter);
      }
      if (mode.endsWith('half-bias')) shadows[0].normalBias *= 0.5;
      if (mode === 'id') {
        const byOriginal = new Map();
        affected.forEach((o, i) => {
          const orig = originals[i],
            k = records.get(orig);
          if (!byOriginal.has(orig)) {
            const tag = orig.clone();
            tag.color?.setRGB(k.label === 1 ? 1 : 0, k.label === 2 ? 1 : 0, k.label === 3 ? 1 : 0);
            tag.map = null;
            tag.vertexColors = false;
            byOriginal.set(orig, tag);
          }
          o.material = byOriginal.get(orig);
        });
      } else if (mode === 'no-receiver-shadow') {
        affected.forEach((o) => (o.receiveShadow = false));
      } else if (mode === 'no-cabin-casters') {
        all.forEach((o) => (o.castShadow = false));
      } else if (mode === 'no-gloss') {
        affected.forEach((o, i) => {
          const orig = originals[i];
          let m = matte.get(orig);
          if (!m) {
            m = orig.clone();
            const inherited = orig.setupLightingModel;
            m.setupLightingModel = function (...args) {
              const model = (inherited ?? Object.getPrototypeOf(this).setupLightingModel).apply(this, args),
                finish = model.finish;
              model.finish = function (builder) {
                const r = builder.getContext().reflectedLight;
                r.directSpecular.mulAssign(0);
                r.indirectSpecular.mulAssign(0);
                return finish.call(this, builder);
              };
              return model;
            };
            matte.set(orig, m);
          }
          o.material = m;
        });
      }
    }
    const { Raycaster, Matrix3, Vector2, Vector3 } = window.__cabinMath;
    const lines = {
      V5: [
        [
          [879, 966],
          [926, 797],
        ],
        [
          [523, 836],
          [814, 924],
        ],
      ],
      V7: [
        [
          [704, 832],
          [871, 784],
        ],
        [
          [840, 670],
          [1092, 754],
        ],
      ],
    };
    const witness = {};
    for (const [preset, segments] of Object.entries(lines)) {
      witness[preset] = [];
      for (const [line, [start, end]] of segments.entries()) {
        const count = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]));
        const ray = new Raycaster(),
          ndc = new Vector2();
        for (let i = 0; i <= count; i++) {
          const x = Math.round(start[0] + ((end[0] - start[0]) * i) / count),
            y = Math.round(start[1] + ((end[1] - start[1]) * i) / count);
          ray.setFromCamera(ndc.set(((x + 0.5) / 1920) * 2 - 1, 1 - ((y + 0.5) / 1080) * 2), poses[preset]);
          const hit = ray.intersectObjects(affected, false)[0];
          if (!hit) continue;
          const { object: o, face: f, barycoord: w } = hit,
            g = o.geometry;
          const normal = new Vector3(),
            M = new Matrix3().getNormalMatrix(o.matrixWorld);
          for (const [j, k] of [f.a, f.b, f.c].entries()) {
            const n = new Vector3().fromBufferAttribute(g.attributes.normal, k);
            if (o.isSkinnedMesh) {
              const p = new Vector3().fromBufferAttribute(g.attributes.position, k);
              n.copy(o.applyBoneTransform(k, n.add(p))).sub(o.applyBoneTransform(k, p));
            }
            normal.addScaledVector(n, w.getComponent(j));
          }
          witness[preset].push({
            line,
            x,
            y,
            t: hit.faceIndex,
            material: o.material.name,
            world: hit.point.toArray(),
            smooth: normal.applyNormalMatrix(M).toArray(),
            face: f.normal.clone().applyNormalMatrix(M).toArray(),
          });
        }
      }
    }
    let sunReference = null;
    if (study === 'frozen') {
      const {
        Mesh,
        BufferGeometry,
        Float32BufferAttribute,
        MeshBasicMaterial,
        DoubleSide,
        MeshBVH,
        CENTER,
        acceleratedRaycast,
      } = window.__cabinMath;
      const geometryCache = new WeakMap(),
        obstacles = [];
      const alphaCutouts = [];
      for (const o of all) {
        const s = o.material;
        if (!s.visible || s.transparent || s.transmission > 0 || !s.colorWrite || !o.layers.isEnabled(0))
          continue;
        if (s.alphaTest > 0) {
          alphaCutouts.push(o.name);
          continue;
        }
        let g = geometryCache.get(o.geometry);
        if (!g || o.isSkinnedMesh) {
          g = new BufferGeometry();
          let positions = o.geometry.getAttribute('position');
          if (o.isSkinnedMesh) {
            const packed = new Float32Array(positions.count * 3),
              v = new Vector3();
            for (let k = 0; k < positions.count; k++) o.getVertexPosition(k, v).toArray(packed, k * 3);
            positions = new Float32BufferAttribute(packed, 3);
          }
          g.setAttribute('position', positions);
          g.setIndex(o.geometry.index);
          g.drawRange = { ...o.geometry.drawRange };
          g.boundsTree = new MeshBVH(g, { strategy: CENTER, indirect: true, verbose: false });
          if (!o.isSkinnedMesh) geometryCache.set(o.geometry, g);
        }
        const m = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
        m.name = o.name;
        m.matrixWorld.copy(o.matrixWorld);
        m.matrixAutoUpdate = false;
        m.raycast = acceleratedRaycast;
        obstacles.push(m);
      }
      const toSun = a.atmosphere.state.sunDirection.clone().normalize(),
        u = new Vector3(0, 1, 0).cross(toSun).normalize(),
        v = toSun.clone().cross(u).normalize();
      const rays = [toSun],
        radius = Math.tan((0.266 * Math.PI) / 180);
      for (let k = 0; k < 12; k++) {
        const t = k * 2.39996323,
          r = radius * Math.sqrt((k + 0.5) / 12);
        rays.push(
          toSun
            .clone()
            .addScaledVector(u, r * Math.cos(t))
            .addScaledVector(v, r * Math.sin(t))
            .normalize(),
        );
      }
      const rc = new Raycaster();
      rc.firstHitOnly = true;
      rc.near = 0.0005;
      rc.far = 7;
      for (const rows of Object.values(witness))
        for (let k = 0; k < rows.length; k += 3) {
          const row = rows[k],
            names = {};
          let open = 0;
          for (const direction of rays) {
            rc.ray.origin.fromArray(row.world).addScaledVector(direction, 0.0005);
            rc.ray.direction.copy(direction);
            const hit = rc.intersectObjects(obstacles, false)[0];
            if (hit) names[hit.object.name] = (names[hit.object.name] ?? 0) + 1;
            else open++;
          }
          row.cabinSunVisibility = open / rays.length;
          row.sunBlockers = names;
        }
      sunReference = {
        directions: rays.length,
        radiusDegrees: 0.266,
        opaqueMeshes: obstacles.length,
        excludedCutouts: alphaCutouts,
      };
    }
    window.__cabinControls = { a, poses, override, restore };
    return {
      adapter: d.adapter,
      revision: d.commit,
      sourceDirty: d.sourceDirty,
      exposure: a.renderer.toneMappingExposure,
      sun: a.atmosphere.state.sunDirection.toArray(),
      shadowBias: a.atmosphere.sun.shadow.bias,
      normalBias: a.atmosphere.sun.shadow.normalBias,
      sunReference,
      shadowState,
      cabinShadow: a.atmosphere.csm.cabinSun
        ? {
            texels: a.atmosphere.csm.cabinSun.light.shadow.mapSize.toArray(),
            span:
              a.atmosphere.csm.cabinSun.light.shadow.camera.right -
              a.atmosphere.csm.cabinSun.light.shadow.camera.left,
            currentWeight: a.atmosphere.csm.cabinSun.weight.value,
            normalBias: a.atmosphere.csm.cabinSun.light.shadow.normalBias,
            depthBias: a.atmosphere.csm.cabinSun.light.shadow.bias,
            depthAllocated: !!a.atmosphere.csm.cabinSun.light.shadow.map?.depthTexture,
            receivers: groups.map((g) => g.filter((o) => a.atmosphere.csm.cabinSun.includes(o)).length),
          }
        : null,
      witness,
      sizes: groups.map((g) => g.length),
      surfaces,
      cameras: Object.fromEntries(
        Object.entries(poses).map(([k, c]) => [
          k,
          { world: c.matrixWorld.toArray(), projection: c.projectionMatrix.toArray() },
        ]),
      ),
    };
  }, study);
  await writeFile(
    path.join(out, 'capture.json'),
    JSON.stringify({ bundle, source: url.href, info, crops }, null, 2),
  );
  for (const [preset, crop] of Object.entries(crops)) {
    await page.evaluate((p) => {
      const { a, poses } = window.__cabinControls;
      a.camera.copy(poses[p], false);
      a.camera.updateMatrixWorld();
      a.pipeline.resetHistory();
    }, preset);
    const filterStudy = [
      ['original', ['direct', 'display']],
      ['filter-linear', ['direct', 'display']],
      ['half-bias', ['direct']],
      ['filter-linear-half-bias', ['direct']],
      ['no-receiver-shadow', ['direct']],
      ['id', ['albedo']],
    ];
    for (const [mode, views] of study === 'frozen'
      ? [
          ['original', ['direct', 'display']],
          ['no-receiver-shadow', ['direct']],
          ['no-cabin-casters', ['direct']],
          ['id', ['albedo']],
        ]
      : study === 'filter'
        ? filterStudy
        : [
            [
              'original',
              [
                'display',
                'beauty-linear',
                'beauty-opaque',
                'albedo',
                'normals',
                'direct',
                'indirect',
                'reflections',
                'visibility',
              ],
            ],
            ['no-receiver-shadow', ['direct']],
            ['no-cabin-casters', ['direct']],
            ['no-gloss', ['direct', 'reflections']],
            ['id', ['albedo']],
          ]) {
      await page.evaluate((m) => window.__cabinControls.override(m), mode);
      for (const view of views) {
        const data = await page.evaluate(
          async ({ view, crop }) => {
            const { a } = window.__cabinControls;
            if (view === 'display') {
              a.pipeline.resetHistory();
              for (let i = 0; i < 25; i++) {
                await new Promise(requestAnimationFrame);
                a.pipeline.render();
              }
              return a.renderer.domElement.toDataURL('image/png').split(',')[1];
            }
            const { width, data } = await a.captureLinear(view);
            const [x, y, w, h] = crop,
              dest = new Float32Array(w * h * 3);
            for (let j = 0; j < h; j++)
              for (let i = 0; i < w; i++) {
                const p = ((y + j) * width + x + i) * 4,
                  q = (j * w + i) * 3;
                dest[q] = data[p];
                dest[q + 1] = data[p + 1];
                dest[q + 2] = data[p + 2];
              }
            const zip = await new Response(
              new Blob([dest]).stream().pipeThrough(new CompressionStream('gzip')),
            ).blob();
            return await new Promise((done) => {
              const r = new FileReader();
              r.onload = () => done(r.result.split(',')[1]);
              r.readAsDataURL(zip);
            });
          },
          { view, crop },
        );
        await writeFile(
          path.join(out, [preset, mode, view].join('-') + (view === 'display' ? '.png' : '.f32.gz')),
          Buffer.from(data, 'base64'),
        );
      }
      if (errors.length) throw Error(errors.join('\n'));
      console.log(preset, mode);
    }
    await page.evaluate(() => window.__cabinControls.restore());
    if (study === 'frozen') {
      const timing = await page.evaluate(async () => {
        const { a } = window.__cabinControls;
        a.pipeline.resetHistory();
        for (let i = 0; i < 20; i++) {
          await new Promise(requestAnimationFrame);
          a.pipeline.render();
        }
        const cpu = [];
        window.__worldTimes.arm();
        for (let i = 0; i < 32; i++) {
          await new Promise(requestAnimationFrame);
          const t = performance.now();
          a.pipeline.render();
          cpu.push(performance.now() - t);
        }
        return { cpu, gpu: await window.__worldTimes.collect(32) };
      });
      await writeFile(path.join(out, preset + '-timing.json'), JSON.stringify(timing));
    }
  }
} finally {
  await browser.close();
}
