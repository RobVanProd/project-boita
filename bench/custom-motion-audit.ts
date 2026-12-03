/**
 * Small native diagnostic of water velocity and the moving coverage of shoreline foam.
 * A correctness check of the reported native adapter. Frame rate is not measured.
 * Optional BIOTA_VULKAN_ICD selects an existing native Vulkan ICD.
 */
import { create, globals } from 'webgpu';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  Scene, OrthographicCamera, PlaneGeometry, Mesh,
  RenderTarget, FloatType, RGBAFormat, LinearSRGBColorSpace, NoToneMapping,
  DoubleSide, Vector3,
} from 'three';
import { WebGPURenderer, MeshBasicNodeMaterial, type NodeMaterial } from 'three/webgpu';
import { vec4, velocity } from 'three/tsl';
import { createWater } from '../src/water';
import { layout } from '../src/world/layout';
import { classifyAdapter } from '../src/tools/validation';
import { sampleWater } from '../src/water/waves';
import type { CoastalWaterMaterial } from '../src/water/material';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputArgument = process.argv.slice(2).find(value => value.startsWith('--out='));
const output = path.resolve(outputArgument?.slice(6) ?? path.join(repository, 'bench/results/custom-motion-audit'));
await mkdir(output, { recursive: true });
const startedAt = new Date().toISOString();
// Replace any older success before adapter creation or shader compilation can
// fail. An interrupted run must remain visibly incomplete.
await writeFile(path.join(output, 'result.json'), JSON.stringify({
  status: 'INCOMPLETE', passed: false, startedAt, stage: 'initializing native motion audit',
  evidenceClass: 'NATIVE_GPU_CORRECTNESS_DIAGNOSTIC', hardwareGate: 'BLOCKED', realtimePerformance: null,
}, null, 2));
const sourcePaths = ['src/water/index.ts', 'src/water/material.ts', 'src/water/shore-wash.ts', 'src/water/waves.ts', 'package-lock.json', 'bench/custom-motion-audit.ts'];
const hashSources = async () => Object.fromEntries(await Promise.all(sourcePaths.map(async filename => [
  filename, createHash('sha256').update(await readFile(path.join(repository, filename))).digest('hex'),
])));
const sourceHashes = await hashSources();

if (process.env.BIOTA_VULKAN_ICD) process.env.VK_ICD_FILENAMES = path.resolve(process.env.BIOTA_VULKAN_ICD);
Object.assign(globalThis, globals);
const animation: { callback: (() => void) | null } = { callback: null };
Object.defineProperty(globalThis, 'self', { value: {
  requestAnimationFrame(fn: () => void) { animation.callback = fn; return 1; },
  cancelAnimationFrame() { animation.callback = null; },
}, configurable: true });
Object.defineProperty(globalThis, 'VideoFrame', { value: class {}, configurable: true });
const gpu = create([process.platform === 'win32' && !process.env.BIOTA_VULKAN_ICD ? 'backend=d3d12' : 'backend=vulkan']);
Object.defineProperty(globalThis.navigator, 'gpu', { value: gpu, configurable: true });
const adapter = await gpu.requestAdapter();
if (!adapter) throw new Error('No native adapter; water/foam motion diagnostic did not render.');
const device = await adapter.requestDevice();
const errors: string[] = [];
device.addEventListener('uncapturederror', event => errors.push(event.error.message));
const codes: { stage: string; code: string }[] = [];
const shaderModule = device.createShaderModule.bind(device);
device.createShaderModule = descriptor => {
  for (const stage of ['vertex', 'fragment']) {
    if (descriptor.code.includes(`@${stage}`)) codes.push({stage, code:descriptor.code});
  }
  return shaderModule(descriptor);
};
const width = 32, height = 32;
let outputTexture: GPUTexture | null = null;
const canvas = { width, height, style: {}, addEventListener() {}, removeEventListener() {} };
const context = {
  canvas,
  configure(configuration: GPUCanvasConfiguration) {
    outputTexture?.destroy();
    outputTexture = device.createTexture({ size: { width, height }, format: configuration.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING });
  },
  getCurrentTexture() {
    if (!outputTexture) throw new Error('Native output target was not configured.');
    return outputTexture;
  },
  unconfigure() { outputTexture?.destroy(); },
};
const renderer = new WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement,
  context: context as unknown as GPUCanvasContext, device, samples: 0 });
await renderer.init();
renderer.setSize(width, height, false); renderer.setPixelRatio(1);
renderer.outputColorSpace = LinearSRGBColorSpace; renderer.toneMapping = NoToneMapping;
renderer.setClearColor(0, 0);
const target = new RenderTarget(width, height, { type: FloatType, format: RGBAFormat, depthBuffer: true });
renderer.setRenderTarget(target);
const scene = new Scene();
const camera = new OrthographicCamera(-4, 4, 4, -4, .1, 100);
camera.position.set(100, 6, 138); camera.lookAt(100, 0, 130); camera.updateMatrixWorld();
const water = createWater(layout);
const environment = (time: number) => ({ time, delta: 0, weather: 'sunset' as const,
  wind: .7, wetness: 0, sunDirection: new Vector3(0, 1, 0) });
water.update(environment(42)); water.update(environment(42));
const sourceWater = water.group.children.find(object => object.name === 'Continuous analytic coastal surface') as Mesh;
function velocityMaterial(source: NodeMaterial) {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide, toneMapped: false });
  material.positionNode = source.positionNode;
  // NodeMaterial's color path clamps negatives. Offset the signed velocity before
  // output and undo it after float readback; never silently discard negative motion.
  material.colorNode = vec4(velocity.add(.5), 0, 1);
  return material;
}
async function readPixels() {
  animation.callback?.(); device.pushErrorScope('validation');
  renderer.render(scene, camera); await device.queue.onSubmittedWorkDone();
  const error = await device.popErrorScope(); if (error) errors.push(error.message);
  return await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height) as Float32Array;
}
async function readVelocity() {
  const pixels=await readPixels();
  // RGBA32Float rows at width 32 already satisfy WebGPU's 256-byte alignment.
  const points: [number, number][] = [];
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] > .99) points.push([pixels[i] - .5, pixels[i + 1] - .5]);
  }
  if (!points.length) throw new Error('Native motion probe produced no covered pixels.');
  return { count: points.length,
    xMin: Math.min(...points.map(point => point[0])), xMax: Math.max(...points.map(point => point[0])),
    yMin: Math.min(...points.map(point => point[1])), yMax: Math.max(...points.map(point => point[1])),
    maxAbs: Math.max(...points.flat().map(Math.abs)) };
}

const waterGeometry = new PlaneGeometry(8, 8, 8, 8);
waterGeometry.rotateX(-Math.PI / 2); waterGeometry.translate(100, 0, 130);
const ocean = new Mesh(waterGeometry, velocityMaterial(sourceWater.material as NodeMaterial)); scene.add(ocean);
await readVelocity(); const waterFrozen = await readVelocity();
water.update(environment(42.1)); const waterMoving = await readVelocity();
const expectedWaterY: number[] = [];
const waterPositions = waterGeometry.getAttribute('position'); camera.updateMatrixWorld();
for (let i = 0; i < waterPositions.count; i++) {
  const x = waterPositions.getX(i), z = waterPositions.getZ(i);
  const before = new Vector3(x, sampleWater(x, z, 42, .7).height, z).project(camera);
  const after = new Vector3(x, sampleWater(x, z, 42.1, .7).height, z).project(camera);
  expectedWaterY.push(after.y - before.y);
}
scene.remove(ocean);
const shoreZ = -30, shoreX = layout.shoreX(shoreZ) + 2;
camera.up.set(0,0,-1);
camera.position.set(shoreX,8,shoreZ);
camera.lookAt(shoreX,0,shoreZ);
camera.updateMatrixWorld();
const foamGeometry = new PlaneGeometry(8,8,8,8);
foamGeometry.rotateX(-Math.PI / 2).translate(shoreX,0,shoreZ);
const foamMaterial = new MeshBasicNodeMaterial({ side: DoubleSide, toneMapped: false });
const sourceWaterMaterial = sourceWater.material as CoastalWaterMaterial;
foamMaterial.positionNode = sourceWaterMaterial.positionNode;
foamMaterial.colorNode = vec4(sourceWaterMaterial.shoreFoamCoverageNode, 0, 0, 1);
const foam = new Mesh(foamGeometry,foamMaterial);
scene.add(foam);

async function readCoverage(time: number) {
  water.update(environment(time));
  water.update(environment(time));
  const pixels = await readPixels();
  return Array.from(pixels).filter((_, i) => i % 4 === 0);
}

const firstCoverage = await readCoverage(42), frozenCoverage = await readCoverage(42);
const movingCoverage = await readCoverage(43.6), soughtCoverage = await readCoverage(42);
// The launch wake is out of reach here. The actual two-source composition must
// reproduce the breaker by itself even when both node graphs are compiled.
foamMaterial.colorNode = vec4(sourceWaterMaterial.surfaceFoamCoverage(), 0, 0, 1);
foamMaterial.needsUpdate = true;
const mixedCoverage = await readCoverage(42);
const mostChange = (reference: number[], sample: number[]) =>
  Math.max(...reference.map((value,i)=>Math.abs(value-sample[i])));
const shorelineFoam = {
  analysedPixels: firstCoverage.length,
  coveredPixels: firstCoverage.filter(value=>value>.01).length,
  maximumCoverage: Math.max(...firstCoverage),
  frozenAbsoluteChange: mostChange(firstCoverage,frozenCoverage),
  movingAbsoluteChange: mostChange(firstCoverage,movingCoverage),
  soughtAbsoluteChange: mostChange(firstCoverage,soughtCoverage),
  mixedAbsoluteChange: mostChange(firstCoverage,mixedCoverage),
};
const sourceHashesAfter = await hashSources();
const changedSources = sourcePaths.filter(filename => sourceHashes[filename] !== sourceHashesAfter[filename]);
const tolerance = 1e-5;
const expectedWaterYRange = [Math.min(...expectedWaterY), Math.max(...expectedWaterY)];
const passed = errors.length === 0 && changedSources.length === 0
  && waterFrozen.maxAbs <= tolerance && shorelineFoam.frozenAbsoluteChange <= tolerance
  && shorelineFoam.soughtAbsoluteChange <= tolerance && shorelineFoam.movingAbsoluteChange > .02
  && shorelineFoam.mixedAbsoluteChange <= tolerance
  && shorelineFoam.coveredPixels > 0 && shorelineFoam.maximumCoverage <= 1
  && waterMoving.maxAbs > tolerance && waterMoving.yMin >= expectedWaterYRange[0] - tolerance
  && waterMoving.yMax <= expectedWaterYRange[1] + tolerance
  && Math.max(Math.abs(waterMoving.xMin), Math.abs(waterMoving.xMax)) <= tolerance;
const result = {
  status: passed ? 'PASSED' : 'FAILED', startedAt,
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim(),
  sourceDirty: Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: repository, encoding: 'utf8' }).trim()),
  sourceHashes, sourceHashesAfter, changedSources,
  evidenceClass: classifyAdapter(adapter.info) === 'software' ? 'SOFTWARE_DIAGNOSTIC' : 'NATIVE_GPU_CORRECTNESS_DIAGNOSTIC',
  hardwareGate: 'BLOCKED', realtimePerformance: null,
  adapter: { vendor: adapter.info.vendor, description: adapter.info.description }, width, height,
  productionNodes: 'createWater(layout) wave positions and surface foam coverage, attached to small plain-Mesh probes',
  waterFrozen, waterMoving, waterExpectedYRange: expectedWaterYRange,
  shorelineFoam, tolerance, errors, passed,
};
await writeFile(path.join(output, 'result.json'), JSON.stringify(result, null, 2));
for (const stage of ['vertex', 'fragment']) {
  const shaders = codes.filter(shader => shader.stage === stage);
  for (const [i, shader] of shaders.entries()) await writeFile(path.join(output, `${stage}-${i}.wgsl`), shader.code);
}
console.log(JSON.stringify(result, null, 2));
water.dispose?.(); waterGeometry.dispose(); foamGeometry.dispose(); ocean.material.dispose(); foam.material.dispose();
target.dispose(); renderer.dispose(); device.destroy();
process.exit(passed ? 0 : 1);
