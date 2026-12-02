/**
 * Small native WebGPU regression for instanced temporal motion, not a speed test.
 * BIOTA_VULKAN_ICD=/path/to/icd.json node --import tsx bench/vegetation-motion.ts
 * Optional: --out=bench/results/vegetation-motion
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { create, globals } from 'webgpu';
import * as T from 'three';
import { MeshStandardNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { attribute, Fn, positionLocal, positionPrevious, sin, uniform, vec3, velocity } from 'three/tsl';
import { classifyAdapter } from '../src/tools/validation';
import { coastalWindPosition } from '../src/vegetation/wind';
import { ImagePipeline } from '../src/renderer/pipeline';
import { staticInstancePreviousPosition } from '../src/renderer/instance-motion';

const width = 64, height = 64;
const output = path.resolve(process.argv.find(value => value.startsWith('--out='))?.slice(6) ?? 'bench/results/vegetation-motion');
await mkdir(output, { recursive: true });
const startedAt = new Date().toISOString();
// Invalidate an earlier PASS before provenance reads or native adapter startup.
// An interrupted rerun must leave an incomplete attempt, never stale success.
await writeFile(path.join(output, 'motion-regression.json'), JSON.stringify({
  status: 'INCOMPLETE', stage: 'collecting source provenance', startedAt,
  evidenceClass: 'NATIVE_GPU_CORRECTNESS_DIAGNOSTIC', commit: null, sourceDirty: null, sourceHashes: {},
}, null, 2));
const reports: Record<string, unknown>[] = [];
const errors: string[] = [];
const sourceHashes: Record<string, string> = {};
for (const file of ['bench/vegetation-motion.ts', 'src/renderer/instance-motion.ts', 'src/renderer/pipeline.ts', 'src/vegetation/index.ts', 'src/vegetation/wind.ts', 'package-lock.json']) {
  sourceHashes[file] = createHash('sha256').update(await readFile(file)).digest('hex');
}
const report = {
  startedAt, evidenceClass: 'NATIVE_GPU_CORRECTNESS_DIAGNOSTIC', performanceClaim: null, parityClaim: null,
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  sourceDirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()), sourceHashes,
  adapter: null as { vendor: string; description: string; architecture: string } | null,
  threeRevision: T.REVISION, outputSize: [width, height], cases: reports, errors,
};
await writeFile(path.join(output, 'motion-regression.json'), JSON.stringify({ ...report,
  status: 'INCOMPLETE', stage: 'initializing native adapter',
}, null, 2));
if (process.env.BIOTA_VULKAN_ICD) process.env.VK_ICD_FILENAMES = path.resolve(process.env.BIOTA_VULKAN_ICD);
Object.assign(globalThis, globals);
Object.defineProperty(globalThis, 'VideoFrame', { value: class {}, configurable: true });
const animation: { callback?: (time?: number) => void } = {};
Object.defineProperty(globalThis, 'self', { value: {
  requestAnimationFrame(callback: (time?: number) => void) { animation.callback = callback; return 1; },
  cancelAnimationFrame() { animation.callback = undefined; },
}, configurable: true });
const gpu = create([process.platform === 'win32' && !process.env.BIOTA_VULKAN_ICD ? 'backend=d3d12' : 'backend=vulkan']);
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });
const adapter = await gpu.requestAdapter();
if (!adapter) throw new Error('Native WebGPU adapter unavailable; motion regression was not run.');
if (classifyAdapter(adapter.info) === 'software') report.evidenceClass = 'SOFTWARE_DIAGNOSTIC';
report.adapter = { vendor: adapter.info.vendor, description: adapter.info.description, architecture: adapter.info.architecture };
await writeFile(path.join(output, 'motion-regression.json'), JSON.stringify({ ...report,
  status: 'INCOMPLETE', stage: 'initializing native device and renderer',
}, null, 2));
const device = await adapter.requestDevice();
device.addEventListener('uncapturederror', event => errors.push(event.error.message));
let canvasTexture: GPUTexture | undefined;
const canvas = { width, height, style: {}, addEventListener() {}, removeEventListener() {} };
const context = {
  canvas,
  configure(config: GPUCanvasConfiguration) {
    canvasTexture = device.createTexture({ size: { width, height }, format: config.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
  },
  getCurrentTexture() { if (!canvasTexture) throw new Error('Canvas not configured'); return canvasTexture; },
  unconfigure() {},
};
const renderer = new WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement,
  context: context as unknown as GPUCanvasContext, device, antialias: false });
await renderer.init(); renderer.setSize(width, height, false); renderer.setPixelRatio(1);
const target = new T.RenderTarget(width, height, { type: T.UnsignedByteType });
renderer.setRenderTarget(target);

interface Configuration { name: string; corrected: boolean; exactWind?: boolean; productionWind?: boolean; gustPulse?: boolean; count?: number; multipleBatches?: boolean; objectStep?: number; windStep?: number }
interface ShaderCapture { vertex: string; fragment: string }

function cpuWind(base: T.Vector3) {
  const phase = base.x * .048 + base.z * .029;
  const primary = Math.sin(42 * .72 + phase) * .7 * .22;
  const flutter = Math.sin(42 * 2.13 + base.x * 1.3 + base.z * .7) * .7 * .025;
  return new T.Vector3(primary + flutter, 0, primary * .37 + flutter * .5);
}

async function runCase(config: Configuration) {
  const scene = new T.Scene(); scene.background = new T.Color('#8899aa');
  scene.add(new T.HemisphereLight(0xffffff, 0x222222, 1));
  const camera = new T.PerspectiveCamera(49, 1, .1, 100); camera.position.set(0, 0, 5); camera.lookAt(0, 0, 0);
  const current = uniform(0), previous = uniform(0);
  const clock = uniform(42), wind = uniform(.7), previousClock = uniform(42), previousWind = uniform(.7);
  if (config.gustPulse) wind.value = previousWind.value = 0;
  const material = new MeshStandardNodeMaterial({ color: '#223311', side: T.DoubleSide });
  material.positionNode = config.productionWind ? coastalWindPosition(clock, wind, previousClock, previousWind) : Fn(() => {
    const base = positionLocal.toVar();
    const phase = base.x.mul(.048).add(base.z.mul(.029));
    const weight = attribute('bend', 'float');
    const displacement = (time: typeof clock, strength: typeof wind) => {
      const primary = sin(time.mul(.72).add(phase)).mul(weight.mul(weight)).mul(strength).mul(.22);
      const flutter = sin(time.mul(2.13).add(base.x.mul(1.3)).add(base.z.mul(.7))).mul(weight).mul(strength).mul(.025);
      return vec3(primary.add(flutter), 0, primary.mul(.37).add(flutter.mul(.5)));
    };
    const oldPosition = base.add(config.exactWind ? displacement(previousClock, previousWind) : vec3(previous, 0, 0));
    positionPrevious.assign(config.corrected ? staticInstancePreviousPosition(oldPosition) : oldPosition);
    return base.add(config.exactWind ? displacement(clock, wind) : vec3(current, 0, 0));
  })();
  const geometry = new T.PlaneGeometry(.8, .8);
  geometry.setAttribute('bend', new T.Float32BufferAttribute([1, 1, 1, 1], 1));
  const meshes: T.InstancedMesh[] = [];
  const matrices: T.Matrix4[] = [];
  for (let batch = 0; batch < (config.multipleBatches ? 2 : 1); batch++) {
    const mesh = new T.InstancedMesh(geometry, material, config.count ?? 1); mesh.name = `motion-probe-${batch}`;
    const matrix = new T.Matrix4().compose(new T.Vector3(config.multipleBatches ? (batch ? .8 : -.8) : .4, 0, 0),
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), .35 + batch * -.6), new T.Vector3(1.2, .7, 1.5));
    mesh.setMatrixAt(0, matrix);
    for (let instance = 1; instance < mesh.count; instance++) mesh.setMatrixAt(instance, new T.Matrix4().makeTranslation(10000 + instance * 2, 10000, 0));
    mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false;
    scene.add(mesh); meshes.push(mesh); matrices.push(matrix);
  }
  const shaderCaptures: ShaderCapture[] = [];
  const backend = renderer.backend as typeof renderer.backend & { createRenderPipeline: (object: {
    object: T.Object3D; getNodeBuilderState(): ShaderCapture;
  }, promises: unknown) => void };
  const originalCreate = backend.createRenderPipeline.bind(backend);
  backend.createRenderPipeline = (object, promises) => {
    if (object.object.name.startsWith('motion-probe-')) {
      const builder = object.getNodeBuilderState() as unknown as { vertexShader: string; fragmentShader: string };
      shaderCaptures.push({ vertex: builder.vertexShader, fragment: builder.fragmentShader });
    }
    originalCreate(object, promises);
  };
  const traces: Record<string, unknown>[] = [];
  let frame = 0;
  for (const mesh of meshes) mesh.onBeforeRender = (_renderer, _scene, activeCamera) => {
    const active = activeCamera as T.PerspectiveCamera;
    traces.push({ frame, mesh: mesh.name, jitter: active.view?.enabled ? [active.view.offsetX, active.view.offsetY] : null,
      projectionOffsets: active.projectionMatrix.elements.slice(8, 10),
      velocityProjectionOffsets: (velocity as unknown as { projectionMatrix?: T.Matrix4 }).projectionMatrix?.elements.slice(8, 10) });
  };
  const pipeline = new ImagePipeline(renderer, scene, camera, 'high', true);
  const frames: Record<string, unknown>[] = [];
  let worstError = 0, largestVelocity = 0;
  for (frame = 0; frame < 6; frame++) {
    previousWind.value = wind.value;
    if (config.gustPulse) wind.value = frame % 2 === 0 ? 0 : 1.8;
    previous.value = current.value; current.value += frame ? config.windStep ?? 0 : 0;
    for (const mesh of meshes) mesh.position.x += frame ? config.objectStep ?? 0 : 0;
    animation.callback?.(performance.now());
    device.pushErrorScope('validation'); pipeline.render(); await device.queue.onSubmittedWorkDone();
    const validation = await device.popErrorScope(); if (validation) errors.push(validation.message);
    // Deliberately inspect the production pipeline's scene MRT rather than
    // substituting a fake velocity shader that could hide its ordering bug.
    const sceneTarget = ((pipeline as unknown as { disposables: { renderTarget?: T.RenderTarget }[] }).disposables[0]).renderTarget!;
    assert.equal(sceneTarget.textures[2].name, 'velocity'); assert.equal(sceneTarget.textures[2].type, T.HalfFloatType);
    const raw = await renderer.readRenderTargetPixelsAsync(sceneTarget, 0, 0, width, height, 2) as Uint16Array;
    for (let batch = 0; batch < meshes.length; batch++) {
      const mesh = meshes[batch], instanceMatrix = matrices[batch];
      const center = (config.exactWind ? cpuWind(new T.Vector3()) : new T.Vector3(current.value, 0, 0))
        .applyMatrix4(instanceMatrix).applyMatrix4(mesh.matrixWorld).project(camera);
      const px = Math.round((center.x * .5 + .5) * width), py = Math.round((.5 - center.y * .5) * height);
      const delta = new T.Vector3(frame ? config.windStep ?? 0 : 0, 0, 0).applyMatrix3(new T.Matrix3().setFromMatrix4(instanceMatrix));
      delta.x += frame ? config.objectStep ?? 0 : 0;
      const expected = [camera.projectionMatrix.elements[0] * delta.x / 5, camera.projectionMatrix.elements[5] * delta.y / 5];
      // A rising gust accelerates toward the negative world X axis on both
      // rotated batches. Falling wind reverses the signed pixel motion.
      const pulse = config.gustPulse && frame > 0 ? (frame % 2 ? -1 : 1) : 0;
      const values: number[][] = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const offset = ((py + dy) * width + px + dx) * 4;
        const value = [T.DataUtils.fromHalfFloat(raw[offset]), T.DataUtils.fromHalfFloat(raw[offset + 1])];
        values.push(value);
        largestVelocity = Math.max(largestVelocity, ...value.map(Math.abs));
        if (pulse) {
          assert.ok(value[0] * pulse > .004 && value[0] * pulse < .22, 'Wind pulse must move both batches in the shared wind direction');
          assert.ok(Math.abs(value[1]) < .005, 'Horizontal wind must preserve world-space canopy height');
        } else worstError = Math.max(worstError, Math.abs(value[0] - expected[0]), Math.abs(value[1] - expected[1]));
      }
      frames.push({ frame, batch, probePixel: [px, py], expectedNdcVelocity: pulse ? null : expected, expectedWorldXDirection: pulse || null, measuredNdcVelocities: values });
    }
  }
  backend.createRenderPipeline = originalCreate;
  const shaderFile = `${config.name}.wgsl.txt`;
  await writeFile(path.join(output, shaderFile), shaderCaptures.map((shader, index) => `// Shader ${index}: vertex\n${shader.vertex}\n// Fragment\n${shader.fragment}`).join('\n'));
  const result = { ...config, worstAbsoluteNdcError: worstError, largestAbsoluteNdcVelocity: largestVelocity,
    tolerance: .0003, passed: config.corrected ? worstError < .0003 : largestVelocity > .02, frames, traces, shaderFile };
  reports.push(result);
  console.log(JSON.stringify({ case: config.name, maxError: worstError, maxVelocity: largestVelocity, passed: result.passed }));
  await writeFile(path.join(output, 'motion-regression.json'), JSON.stringify({ ...report, status: 'INCOMPLETE' }, null, 2));
  pipeline.dispose(); geometry.dispose(); material.dispose(); meshes.forEach(mesh => mesh.dispose());
  assert.ok(result.passed, `Motion regression failed: ${config.name} (error ${worstError})`);
}

try {
  await runCase({ name: 'before-static-wind', corrected: false, exactWind: true });
  await runCase({ name: 'fixed-static-wind', corrected: true, exactWind: true });
  await runCase({ name: 'fixed-shared-material-batches', corrected: true, exactWind: true, multipleBatches: true });
  await runCase({ name: 'fixed-large-static-batch', corrected: true, exactWind: true, count: 1001 });
  await runCase({ name: 'fixed-whole-mesh-translation', corrected: true, objectStep: .05 });
  await runCase({ name: 'fixed-changing-wind', corrected: true, windStep: .04 });
  await runCase({ name: 'fixed-negative-motion', corrected: true, objectStep: -.05, windStep: -.04 });
  await runCase({ name: 'production-spatial-wind-frozen', corrected: true, productionWind: true, multipleBatches: true });
  await runCase({ name: 'production-spatial-wind-large-batch', corrected: true, productionWind: true, count: 1001 });
  await runCase({ name: 'production-spatial-wind-rising-and-falling', corrected: true, productionWind: true, gustPulse: true, multipleBatches: true });
  assert.deepEqual(errors, []);
  await writeFile(path.join(output, 'motion-regression.json'), JSON.stringify({ ...report, status: 'PASS' }, null, 2));
} catch (error) {
  await writeFile(path.join(output, 'motion-regression.json'), JSON.stringify({ ...report, status: 'FAIL', failure: String(error) }, null, 2));
  throw error;
} finally {
  // Expected teardown should not be reported as an unexpected device loss.
  renderer.onDeviceLost = () => {};
  target.dispose(); renderer.dispose(); canvasTexture?.destroy(); device.destroy();
}
