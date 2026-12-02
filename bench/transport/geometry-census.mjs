import { chromium } from 'playwright';
import { Vector3 } from 'three';
import { reviewCameraPose } from '../../src/core/review-camera.ts';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { installBufferCapture } from './census-buffers.mjs';
const [base, out, sha] = process.argv.slice(2),
  profileURL = new URL(base);
profileURL.search = new URLSearchParams({
  quality: 'high',
  hideUI: '1',
  preset: 'V6',
  weather: 'wet',
  freeze: '1',
  time: '42',
  transportFixture: '1',
  roadReflections: 'refresh',
});
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  if (process.env.BIOTA_CENSUS_BUFFERS === '1') await installBufferCapture(p, out);
  await p.addInitScript(() => {
    const state = (window.nativeCensus = { active: false, object: null, draws: [] });
    const topology = new WeakMap(),
      currentPipeline = new WeakMap(),
      passes = new WeakMap(),
      views = new WeakMap();
    const method = (proto, name, wrap) => {
      const original = proto[name];
      proto[name] = wrap(original);
    };
    method(
      GPUDevice.prototype,
      'createRenderPipeline',
      (fn) =>
        function (d) {
          const v = fn.call(this, d);
          topology.set(v, d.primitive?.topology ?? 'triangle-list');
          return v;
        },
    );
    method(
      GPUDevice.prototype,
      'createRenderPipelineAsync',
      (fn) =>
        async function (d) {
          const v = await fn.call(this, d);
          topology.set(v, d.primitive?.topology ?? 'triangle-list');
          return v;
        },
    );
    method(
      GPUTexture.prototype,
      'createView',
      (fn) =>
        function (...d) {
          const view = fn.apply(this, d);
          views.set(view, this.label);
          return view;
        },
    );
    method(
      GPUCommandEncoder.prototype,
      'beginRenderPass',
      (fn) =>
        function (d) {
          const v = fn.call(this, d);
          if (state.active)
            passes.set(v, {
              index: state.nextPass++,
              name: d.label,
              colors: d.colorAttachments.map((c) => (c ? views.get(c.view) : null)),
              depth: views.get(d.depthStencilAttachment?.view),
            });
          return v;
        },
    );
    method(
      GPURenderPassEncoder.prototype,
      'setPipeline',
      (fn) =>
        function (v) {
          currentPipeline.set(this, v);
          return fn.call(this, v);
        },
    );
    for (const name of ['draw', 'drawIndexed'])
      method(
        GPURenderPassEncoder.prototype,
        name,
        (fn) =>
          function (...a) {
            if (state.active) {
              const shape = topology.get(currentPipeline.get(this)) ?? 'triangle-list',
                count = a[0],
                instances = a[1] ?? 1;
              const tris =
                shape === 'triangle-list'
                  ? Math.floor(count / 3) * instances
                  : shape === 'triangle-strip'
                    ? Math.max(0, count - 2) * instances
                    : 0;
              state.draws.push({ pass: passes.get(this), data: state.object, triangles: tris, instances });
            }
            return fn.apply(this, a);
          },
      );
  });
  await p.goto(profileURL.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__BIOTA_TRANSPORT__ && window.__BIOTA__?.ready, null, {
    timeout: 240000,
  });
  const script = await p.locator('script[src]').first().getAttribute('src'),
    response = await p.request.get(new URL(script, profileURL).href),
    digest = createHash('sha256')
      .update(await response.body())
      .digest('hex');
  if (digest !== sha) throw Error('Wrong bundle ' + digest);
  const options = [2, 24, 33.5, 48, 57].map((time) => {
    const eye = new Vector3(),
      target = new Vector3();
    reviewCameraPose(time, eye, target);
    return { time, eye: eye.toArray(), target: target.toArray() };
  });
  const result = await p.evaluate(async (points) => {
    const api = window.__BIOTA_TRANSPORT__,
      app = window.__BIOTA__,
      profile = window.nativeCensus,
      renderer = api.renderer;
    api.stopLoop();
    const orig = renderer.renderObject;
    renderer.renderObject = function (object, scene, camera, geometry, material, ...rest) {
      const old = profile.object;
      if (profile.active) {
        let top = object;
        while (top.parent && top.parent !== scene) top = top.parent;
        const target = renderer.getRenderTarget();
        const isMirror = target?.textures?.some((t) => t.name === 'trafficHit');
        const owner = isMirror
          ? 'reflected traffic'
          : scene === api.scene
            ? top.name || top.type
            : scene.name || 'postprocessing';
        const label = object.name || object.parent?.name || object.type;
        profile.object = {
          owner,
          label,
          material: material.name || material.type,
          shadow: !!scene.overrideMaterial,
          geometry: geometry.uuid,
        };
      }
      try {
        return orig.call(this, object, scene, camera, geometry, material, ...rest);
      } finally {
        profile.object = old;
      }
    };
    const shots = [];
    for (const point of points) {
      app.setTime(42 + point.time);
      api.camera.position.fromArray(point.eye);
      api.controls.target.fromArray(point.target);
      api.camera.lookAt(api.controls.target);
      api.camera.updateMatrixWorld(true);
      api.pipeline.render();
      await new Promise(requestAnimationFrame);
      profile.draws = [];
      profile.nextPass = 0;
      profile.active = true;
      try {
        api.pipeline.render();
      } finally {
        profile.active = false;
      }
      const stats = app.getDiagnostics(false);
      shots.push({
        point,
        draws: profile.draws,
        app: { drawCalls: stats.drawCalls, triangles: stats.triangles },
      });
      if (window.captureCensusBuffers && (point.time === 2 || point.time === 48))
        await window.captureCensusBuffers(point.time);
    }
    renderer.renderObject = orig;
    return shots;
  }, options);
  await writeFile(
    path.join(out, 'geometry-census.json'),
    JSON.stringify({ sha256: digest, url: profileURL.href, shots: result }, null, 2),
  );
  console.log(
    result.map((s) => [s.point.time, s.draws.length, s.draws.reduce((n, d) => n + d.triangles, 0), s.app]),
  );
} finally {
  await browser.close();
}
