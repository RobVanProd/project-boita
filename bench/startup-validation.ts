/**
 * Tiny native WebGPU regression: a deliberately invalid shader must block ready.
 * npm run bench:startup -- --out=bench/results/startup-validation
 * Optional BIOTA_VULKAN_ICD selects an existing native Vulkan ICD.
 * This checks error handling, not browser compatibility or GPU performance.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { create, globals } from 'webgpu';
import { Mesh, PerspectiveCamera, PlaneGeometry, REVISION, Scene } from 'three';
import { NodeMaterial, WebGPURenderer } from 'three/webgpu';
import { wgslFn } from 'three/tsl';
import { captureThreeRenderErrors, validateGraphicsStartup } from '../src/renderer/renderer';
import { classifyAdapter, type AdapterInfoEvidence } from '../src/tools/validation';

const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.resolve(process.argv.find(value=>value.startsWith('--out='))?.slice(6)
  ??path.join(repository,'bench/results/startup-validation'));
await mkdir(output,{recursive:true});
const destination=path.join(output,'result.json'),startedAt=new Date().toISOString();
// A rerun must invalidate an earlier success before hashing, native adapter
// acquisition or shader compilation can fail or be interrupted.
await writeFile(destination,JSON.stringify({status:'INCOMPLETE',passed:false,startedAt,
  stage:'collecting source provenance',performanceClaim:null,parityClaim:null},null,2));
const sourceHashes:Record<string,string>={};
for(const source of ['bench/startup-validation.ts','src/renderer/renderer.ts','src/tools/validation.ts','package.json','package-lock.json']) {
  sourceHashes[source]=createHash('sha256').update(await readFile(path.join(repository,source))).digest('hex');
}
const errors:string[]=[],uncapturedErrors:string[]=[];
const report={
  status:'INCOMPLETE',passed:false,stage:'initializing native adapter',startedAt,
  evidenceClass:'NATIVE_GPU_CORRECTNESS_DIAGNOSTIC',performanceClaim:null,parityClaim:null,
  purpose:'PASS means the intentional invalid shader was rejected before ready, with original diagnostics retained.',
  commit:execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim(),
  sourceDirty:Boolean(execFileSync('git',['status','--porcelain'],{cwd:repository,encoding:'utf8'}).trim()),
  sourceHashes,adapter:null as AdapterInfoEvidence|null,adapterClass:'unknown' as ReturnType<typeof classifyAdapter>,
  threeRevision:REVISION,outputSize:[16,16],compileResolved:false,ready:false,
  expectedFailureCaptured:false,exactMessagesPreserved:false,rejection:null as string|null,
  errors,uncapturedErrors,failure:null as string|null,
};
const save=()=>writeFile(destination,JSON.stringify(report,null,2));
await save();
if(process.env.BIOTA_VULKAN_ICD)process.env.VK_ICD_FILENAMES=path.resolve(process.env.BIOTA_VULKAN_ICD);
Object.assign(globalThis,globals);
Object.defineProperty(globalThis,'VideoFrame',{value:class{},configurable:true});
Object.defineProperty(globalThis,'self',{value:{requestAnimationFrame(){return 1;},cancelAnimationFrame(){}},configurable:true});
const gpu=create([process.platform === 'win32' && !process.env.BIOTA_VULKAN_ICD ? 'backend=d3d12' : 'backend=vulkan']);
Object.defineProperty(globalThis.navigator,'gpu',{value:gpu,configurable:true});
let device:GPUDevice|undefined,renderer:WebGPURenderer|undefined,surface:GPUTexture|undefined;
let release:(()=>void)|undefined;
const geometry=new PlaneGeometry(1,1),material=new NodeMaterial();
try {
  const adapter=await gpu.requestAdapter();
  if(!adapter)throw new Error('No native WebGPU adapter; startup validation regression did not run.');
  report.adapter={vendor:adapter.info.vendor,architecture:adapter.info.architecture,device:adapter.info.device,description:adapter.info.description};
  report.adapterClass=classifyAdapter(report.adapter);
  if(report.adapterClass==='software')report.evidenceClass='SOFTWARE_DIAGNOSTIC';
  report.stage='initializing native device and renderer';await save();
  device=await adapter.requestDevice();
  const activeDevice=device;
  activeDevice.addEventListener('uncapturederror',event=>{
    const message=`Uncaptured WebGPU: ${event.error.message}`;uncapturedErrors.push(message);errors.push(message);
  });
  const canvas={width:16,height:16,style:{},addEventListener(){},removeEventListener(){}};
  const context={
    canvas,
    configure(config:GPUCanvasConfiguration){
      surface?.destroy();surface=activeDevice.createTexture({size:[16,16],format:config.format,
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    },
    getCurrentTexture(){if(!surface)throw new Error('Native canvas was not configured.');return surface;},
    unconfigure(){},
  };
  renderer=new WebGPURenderer({canvas:canvas as unknown as HTMLCanvasElement,
    context:context as unknown as GPUCanvasContext,device:activeDevice,antialias:false});
  await renderer.init();renderer.setSize(16,16,false);
  const activeRenderer=renderer,scene=new Scene(),camera=new PerspectiveCamera(49,1,.1,100);
  camera.position.z=3;
  const missingSymbol='missing_biota_probe_value';
  material.fragmentNode=wgslFn(`fn deliberatelyInvalidColor() -> vec4<f32> { return ${missingSymbol}; }`)();
  scene.add(new Mesh(geometry,material));
  release=captureThreeRenderErrors(message=>errors.push(message));
  report.stage='compiling intentional invalid shader';await save();
  try {
    await validateGraphicsStartup(activeDevice,errors,async()=>{
      await activeRenderer.compileAsync(scene,camera);
      // In pinned r181 this resolves despite the failed pipeline. The validator
      // must retain Three's nested error-scope log as well as the WGSL error.
      report.compileResolved=true;activeRenderer.render(scene,camera);
    });
    report.ready=true;
  } catch(error){report.rejection=error instanceof Error?error.message:String(error);}
  const parseErrorCaptured=errors.some(message=>message.includes(missingSymbol));
  const nestedErrorCaptured=errors.some(message=>message.startsWith('THREE.')&&/Invalid ShaderModule|RenderPipeline/.test(message));
  report.exactMessagesPreserved=errors.length>0&&errors.every(message=>report.rejection?.includes(message));
  report.expectedFailureCaptured=!report.ready&&report.rejection!==null&&parseErrorCaptured&&nestedErrorCaptured;
  assert.equal(report.compileResolved,true,'Pinned Three compileAsync behavior changed; review this reproduction.');
  assert.equal(report.expectedFailureCaptured,true,'Invalid shader was accepted or its original diagnostics were lost.');
  assert.equal(report.exactMessagesPreserved,true,'Startup rejection did not retain every captured message verbatim.');
  assert.deepEqual(uncapturedErrors,[],'Expected shader failures must remain inside the startup validation scopes.');
} catch(error) {
  report.status='FAIL';report.failure=error instanceof Error?error.message:String(error);await save();throw error;
} finally {
  try {
    release?.();geometry.dispose();material.dispose();
    if(renderer){renderer.onDeviceLost=()=>{};renderer.dispose();}
    surface?.destroy();device?.destroy();
  } catch(error) {
    report.status='FAIL';report.stage='cleanup';report.failure=error instanceof Error?error.message:String(error);await save();throw error;
  }
}
report.status='PASS';report.passed=true;report.stage='complete';await save();
console.log(JSON.stringify({passed:true,evidenceClass:report.evidenceClass,compileResolved:report.compileResolved,
  ready:report.ready,expectedFailureCaptured:report.expectedFailureCaptured,exactMessagesPreserved:report.exactMessagesPreserved,
  capturedErrors:errors.length,report:destination}));
