/** Registered eight-second heavy-tour samples. Submission, native counts and GPU timing are separate passes. */
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Vector3 } from 'three';
import { reviewCameraPose } from '../../src/core/review-camera.ts';
import { installSubmissionAudit } from './submission-instrument.mjs';
import { steadyVelocity } from './steady-velocity.mjs';
import { installGPUTimestamps } from './world-timestamps.mjs';
const [origin, output, expected, mode = 'pace', start = '44', attachmentMode = 'none'] = process.argv.slice(2);
const startSeconds = Number(start);
if (!Number.isFinite(startSeconds) || startSeconds < 0 || startSeconds > 52) {
  throw Error('The eight-second interval must lie within the tour');
}
const station = JSON.parse(await readFile(new URL('./station-replay.json',import.meta.url),'utf8'));
const url = new URL(origin);
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  !output ||
  !/^[a-f0-9]{64}$/.test(expected) ||
  !['pace', 'trace', 'steady'].includes(mode) || !['none','gbuffer'].includes(attachmentMode)
)
  throw Error('Supply a local release, output, module SHA256, and pace, trace or steady mode');
url.search = new URLSearchParams({
  preset: 'V6',
  time: String(42 + startSeconds),
  quality: 'high',
  weather: 'wet',
  transportFixture: '1',
  freeze: '1',
  hideUI: '1',
});
const poses = Array.from({ length: 240 }, (_, i) => {
  const s = startSeconds + i / 30,
    p = new Vector3(),
    t = new Vector3();
  reviewCameraPose(s, p, t);
  return { second: 42 + s, eye: p.toArray(), target: t.toArray() };
});
await mkdir(output, { recursive: true });
const save = (name, value) => writeFile(path.join(output, name), JSON.stringify(value) + '\n');
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--start-maximized'] });
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.bringToFront();
  if (mode === 'trace') {
    await p.addInitScript(installGPUTimestamps);
    await p.addInitScript(() => {
      const descriptors=[], originals=new Map();
      for (const method of ['createShaderModule','createRenderPipeline','createRenderPipelineAsync']) {
        const original=GPUDevice.prototype[method];
        originals.set(method,original);
        GPUDevice.prototype[method]=function(desc) {
          descriptors.push({method,label:desc.label??'',vertex:desc.vertex?.module?.label??'',fragment:desc.fragment?.module?.label??'',shaderBytes:desc.code?.length??0});
          return original.call(this,desc);
        };
      }
      window.__startupPipelines=()=>{
        for (const [method, original] of originals) GPUDevice.prototype[method]=original;
        return descriptors;
      };
    });
  }
  await p.goto(url.href, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(
    () => window.__BIOTA__?.ready || document.querySelector('#unsupported')?.hidden === false,
    null,
    { timeout: 240000 },
  );
  const module = await p.locator('script[src]').first().getAttribute('src');
  if (
    createHash('sha256')
      .update(await (await p.request.get(new URL(module, url).href)).body())
      .digest('hex') !== expected
  )
    throw Error('Mismatched runtime');
  const info = await p.evaluate(async (poses) => {
    const a = window.__BIOTA__, t = window.__BIOTA_TRANSPORT__;
    if (!a?.ready || !t || !document.hasFocus()) {
      throw Error(document.querySelector('#unsupported-message')?.textContent || 'Unavailable native render');
    }
    const p = t.pipeline;
    await t.stopLoop();
    const d = a.getDiagnostics(false);
    if (
      d.backend !== 'webgpu' ||
      d.adapter.architecture !== 'rdna-3' ||
      d.internalResolution.width !== 1920 ||
      d.quality !== 'high'
    )
      throw Error('Unexpected native settings');
    let phase = 0;
    const reset = p.resetHistory,
      gi = p.screenLight,
      update = gi.updateBefore;
    gi.updateBefore = function (frame) {
      const f = Object.create(frame);
      f.frameId = phase;
      return update.call(this, f);
    };
    window.__heavyReset = () => {
      p.resetHistory();
      p.temporal._jitterIndex = 0;
      phase = 0;
    };
    window.__heavyStep = (i, alternate) => {
      const pose = alternate ?? poses[i],
        start = performance.now();
      p.resetHistory = () => {};
      try {
        a.setTime(pose.second);
      } finally {
        p.resetHistory = reset;
      }
      t.camera.position.fromArray(pose.eye);
      t.camera.lookAt(...pose.target);
      t.camera.updateMatrixWorld(true);
      const updated = performance.now();
      p.render();
      phase++;
      return { update: updated - start, submit: performance.now() - updated };
    };
    const buffers = new Set();
    let rigidProxies = 0, fleetDepthGroups = 0;
    t.scene.traverse((object) => {
      if (object.name === 'rigid-vehicle-shadow') rigidProxies++;
      if (object.name === 'fleet-depth-transforms' && object.isBatchedMesh) {
        fleetDepthGroups++;
        for (const attribute of Object.values(object.geometry.attributes)) buffers.add(attribute.array.buffer);
        if (object.geometry.index) buffers.add(object.geometry.index.array.buffer);
      }
    });
    const matrixRanges = [];
    const groundName=/^(Meadow grass cell |Dune grass cell |Photographic verge |Station margin grass |Bank grass runners |Pennywort on the mown verge )/;
    t.scene.traverse(object => {
      const parts=object.userData.groundSourceCells ?? (object.isInstancedMesh && groundName.test(object.name)
        ? [{name:object.name,start:0,count:object.count}] : []);
      for (const {name,start,count} of parts) {
        const bytes=object.instanceMatrix.array.subarray(start*16,(start+count)*16);
        matrixRanges.push(crypto.subtle.digest('SHA-256',bytes).then(digest=>({
          name,count,sha256:Array.from(new Uint8Array(digest), n=>n.toString(16).padStart(2,'0')).join(''),
        })));
      }
    });
    const groundCells=(await Promise.all(matrixRanges)).sort((a,b)=>a.name.localeCompare(b.name)||a.sha256.localeCompare(b.sha256));
    return {
      rigidProxies,
      groundCells,
      startupPipelines: window.__startupPipelines?.(),
      fleetDepthGroups,
      packedDepthBytes: [...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0),
      adapter: d.adapter,
      commit: d.commit,
      sourceDirty: d.sourceDirty,
      profile: d.quality,
      fov: t.camera.fov, near:t.camera.near, far:t.camera.far,
      viewport: [innerWidth, innerHeight],
      fleet: d.assets.filter((a) => a.id.startsWith('city-sample-city-')),
    };
  }, poses);
  if (mode === 'steady' || (mode === 'trace' && attachmentMode === 'gbuffer')) {
    // Capture both stationary views immediately after the ordinary startup path,
    // before warming the moving replay or attaching the native draw profiler.
    const studies = await steadyVelocity(p, info);
    await save('steady-velocity.json', {bundle: expected, info, studies});
    if (errors.length) throw Error(errors.join('\n'));
  }
  if (mode !== 'steady') {
    await runReplay(p, info, errors);
  }
  if (mode === 'trace' && process.env.BIOTA_UNIFORM_PROFILE === '1') {
    const { inspectUniformWrites } = await import('./inspect-uniform-writes.mjs');
    await p.evaluate(({fov, near, far}) => {window.__heavyOptics = {fov, near, far};}, info);
    await save('uniform-writes.json', {bundle: expected, ...await inspectUniformWrites(p)});
  }
} finally {
  await browser.close();
}

async function runReplay(p, info, errors) {
  await p.evaluate(async optics => {
    const camera = window.__BIOTA_TRANSPORT__.camera;
    camera.fov = optics.fov;
    camera.near = optics.near;
    camera.far = optics.far;
    camera.updateProjectionMatrix();
    window.__heavyReset();
    for (let i = 0; i < 240; i++) {
      await new Promise(requestAnimationFrame);
      window.__heavyStep(i);
    }
  }, info);
  if (mode === 'trace') {
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    await p.evaluate(async () => {
      window.__heavyReset();
      for (let i = 0; i < 120; i++) {
        await new Promise(requestAnimationFrame);
        window.__heavyStep(i);
      }
    });
    const { profile } = await cdp.send('Profiler.stop');
    await save('cpu-profile.json', profile);
    await cdp.detach();
    await p.evaluate(installSubmissionAudit);
  }
  const run = await p.evaluate(async ({mode,attachmentMode,station}) => {
    const t = window.__BIOTA_TRANSPORT__,
      p = t.pipeline,
      stages = {},
      raw = [],
      gpu = [],
      witness = {}, attachments = {};
    const scopes = [];
    let measuring = false;
    const observe = (obj, fn, name) => {
      if (!obj?.[fn]) return;
      const orig = obj[fn];
      obj[fn] = function (...args) {
        if (!measuring) return orig.apply(this, args);
        const start = performance.now();
        const result = orig.apply(this, args);
        stages[name] = (stages[name] ?? 0) + performance.now() - start;
        return result;
      };
    };
    if (mode === 'trace') {
      for (const [obj, fn, name] of [
        [p, 'render', 'whole'],
        [p.scenePass, 'updateBefore', 'mainIncludingShadows'],
        [p.temporal, 'updateBefore', 'temporalIncludingSource'],
        [p.screenLight, 'updateBefore', 'SSGI'],
        [t.trafficReflections, 'prepare', 'wetReflections'],
        [t.windshieldReflections, 'prepare', 'pane'],
      ])
        observe(obj, fn, name);
      t.atmosphere.csm._shadowNodes.forEach((n, i) => observe(n, 'updateBefore', 'cascade' + i));
    }
    measuring = true;
    for (let rep = 0; rep < (mode === 'pace' ? 2 : 1); rep++) {
      window.__heavyReset();
      let last = null;
      for (let i = 0; i < 240; i++) {
        const now = await new Promise(requestAnimationFrame);
        if (mode === 'trace' && i === 0) window.__worldTimes.arm();
        if (mode === 'trace') window.__submissionAudit.begin(i);
        const { update, submit } = window.__heavyStep(i);
        if (mode === 'trace') scopes.push(window.__submissionAudit.end());
        raw.push({ rep, i, interval: last === null ? null : now - last, submit, update });
        last = now;
        if (mode === 'trace' && i === 24) gpu.push(await window.__worldTimes.collect(16));
      }
    }
    measuring = false;
    if (mode === 'pace' || attachmentMode === 'gbuffer') {
      window.__heavyReset();
      for (let i = 0; i < 240; i++) {
        await new Promise(requestAnimationFrame);
        window.__heavyStep(i);
        if ([0, 70, 143, 238].includes(i)) {
          witness[i] = t.renderer.domElement.toDataURL().split(',')[1];
          if (attachmentMode==='gbuffer') {
            const target=p.scenePass.renderTarget;
            for (const name of ['normal','velocity','transport']) {
              const id=target.textures.findIndex(texture=>texture.name===name);
              if (id<0 || target.width!==1920 || target.height!==1080) throw Error('Unexpected native MRT');
              for (const y of [472,640]) {
                const data=await t.renderer.readRenderTargetPixelsAsync(target,0,y,1920,32,id);
                if (data.byteLength!==1920*32*8) throw Error('Unexpected MRT row layout');
                const bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
                let packed='';
                for (let j=0;j<bytes.length;j+=32768) packed+=String.fromCharCode(...bytes.subarray(j,j+32768));
                attachments[i+'-'+name+'-'+y]=btoa(packed);
              }
            }
          }
        }
      }
    }
    if (attachmentMode === 'gbuffer') {
      t.camera.fov=station.fov;t.camera.near=station.near;t.camera.far=station.far;t.camera.updateProjectionMatrix();
      window.__heavyReset();
      for (let i=0;i<station.frames;i++) {
        const u=Math.max(0,(i-station.stationaryFrames+1)/(station.frames-station.stationaryFrames));
        const weight=u*u*(3-2*u), lerp=(a,b)=>a.map((v,j)=>v+(b[j]-v)*weight);
        await new Promise(requestAnimationFrame);
        window.__heavyStep(i,{second:station.startTime+i/station.fps,eye:lerp(station.eyeStart,station.eyeEnd),target:lerp(station.targetStart,station.targetEnd)});
        if ([44,119].includes(i)) witness['station-'+i]=t.renderer.domElement.toDataURL().split(',')[1];
      }
    }
    return {
      raw,
      stages,
      scopes,
      gpu,
      witness,
      attachments,
      audit: mode === 'trace' ? window.__submissionAudit.finish() : null,
      errors: window.__BIOTA__.getDiagnostics(false).errors,
    };
  }, {mode,attachmentMode,station});
  if (errors.length || run.errors.length) throw Error([...errors, ...run.errors].join('\n'));
  for (const [i, data] of Object.entries(run.witness))
    await writeFile(path.join(output, mode + '-' + i + '.png'), Buffer.from(data, 'base64'));
  delete run.witness;
  for (const [key,data] of Object.entries(run.attachments))
    await writeFile(path.join(output,'mrt-'+key+'.f16'),Buffer.from(data,'base64'));
  delete run.attachments;
  await save(mode + '.json', { bundle: expected, startSeconds, mode, info, ...run });
  if (mode === 'pace' && attachmentMode === 'gbuffer') {
    await save('steady-velocity.json',{bundle:expected,info,studies:await steadyVelocity(p,info)});
  }
  if (errors.length) throw Error(errors.join('\n'));
  console.log(mode, run.raw.length);
}
