import { separateCutoutShadows } from './shadow-overrides';
import { stabilizeShadowInstanceUniforms } from './shadow-instance-uniforms';
import { ACESFilmicToneMapping, getConsoleFunction, PCFShadowMap, setConsoleFunction, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import type { AdapterInfoEvidence, BackendEvidence } from '../tools/validation';

export interface RendererContext extends BackendEvidence {
  renderer:WebGPURenderer;
  features:string[];
  limits:Record<string,number>;
  validateStartup:(work:()=>void|Promise<void>)=>Promise<void>;
  waitForSubmission:()=>Promise<void>;
}

type ValidationDevice=Pick<GPUDevice,'pushErrorScope'|'popErrorScope'>&{
  queue:Pick<GPUQueue,'onSubmittedWorkDone'>;
};
const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error);

/** r181 consumes pipeline errors in its own scopes and reports them through this hook. */
export function captureThreeRenderErrors(report:(message:string)=>void):()=>void {
  const previous=getConsoleFunction();
  const capture:ReturnType<typeof getConsoleFunction>=(level,message,...parameters)=>{
    if(level==='error')report([message,...parameters.map(errorMessage)].join(' '));
    if(previous)previous(level,message,...parameters);
    else console[level](message,...parameters);
  };
  setConsoleFunction(capture);
  return ()=>{if(getConsoleFunction()===capture)setConsoleFunction(previous);};
}

/** Resolve only after submitted GPU work and every matching error scope completes. */
export async function validateGraphicsStartup(device:ValidationDevice|undefined,errors:string[],work:()=>void|Promise<void>):Promise<void> {
  const scopes:GPUErrorFilter[]=[];
  let operationFailed=false,operationFailure:unknown;
  try {
    if(device)for(const filter of ['validation','out-of-memory','internal'] as const){device.pushErrorScope(filter);scopes.push(filter);}
    await work();
  } catch(error) {
    operationFailed=true;operationFailure=error;
  }
  if(device) {
    // Also drain already submitted work when the callback throws, then close all
    // scopes. Otherwise a failed attempt can leak scopes into a later attempt.
    try{await device.queue.onSubmittedWorkDone();}
    catch(error){errors.push(`WebGPU queue: ${errorMessage(error)}`);}
    while(scopes.length) {
      const filter=scopes.pop()!;
      try {
        const error=await device.popErrorScope();
        if(error)errors.push(`WebGPU ${filter}: ${error.message}`);
      } catch(error){errors.push(`WebGPU ${filter} error scope: ${errorMessage(error)}`);}
    }
  }
  // Include earlier initialization errors, and errors Three consumed internally.
  // compileAsync() in r181 can resolve while individual pipelines are invalid.
  if(errors.length) {
    const messages=[...new Set([...errors,...(operationFailed?[errorMessage(operationFailure)]:[])])];
    throw new Error(`Graphics startup failed:\n${messages.join('\n')}`,operationFailed?{cause:operationFailure}:undefined);
  }
  if(operationFailed)throw operationFailure;
}

/** Own the adapter and pass its exact device to Three: metadata cannot refer to a different GPU. */
export async function createRenderer(canvas:HTMLCanvasElement,compatibility:boolean,errors:string[],timeGPU=false):Promise<RendererContext> {
  let adapterInfo:AdapterInfoEvidence|null=null;
  let features:string[]=[];
  let limits:Record<string,number>={};
  let device:GPUDevice|undefined;
  if(compatibility&&!canvas.getContext('webgl2'))throw new Error('This browser cannot create a WebGPU or WebGL graphics context. The scene needs a browser with graphics acceleration; the downloadable source and evidence runner remain available.');
  if(!compatibility) {
    if(!navigator.gpu)throw new Error('WebGPU is unavailable in this browser. Open in a recent Chrome or Edge on your desktop, or choose the clearly marked compatibility preview.');
    const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
    if(!adapter)throw new Error('The browser could not provide a WebGPU adapter. Enable hardware acceleration or choose the compatibility preview.');
    const info=adapter.info;
    adapterInfo={vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description,isFallbackAdapter:(adapter as GPUAdapter & {isFallbackAdapter?:boolean}).isFallbackAdapter};
    features=Array.from(adapter.features).sort();
    for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(adapter.limits))) {
      const value=adapter.limits[key as keyof GPUSupportedLimits];
      if(typeof value==='number')limits[key]=value;
    }
    const supported=['float32-filterable','float32-blendable','shader-f16','texture-compression-bc','texture-compression-etc2','texture-compression-astc','rg11b10ufloat-renderable','bgra8unorm-storage','depth-clip-control'].filter(f=>adapter.features.has(f as GPUFeatureName)) as GPUFeatureName[];
    if(timeGPU && adapter.features.has('timestamp-query'))supported.push('timestamp-query');
    device=await adapter.requestDevice({requiredFeatures:supported});
    features=Array.from(device.features).sort();
    limits={};
    for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(device.limits))) {
      const value=device.limits[key as keyof GPUSupportedLimits];
      if(typeof value==='number')limits[key]=value;
    }
    device.addEventListener('uncapturederror',e=>{
      const message=`WebGPU: ${e.error.message}`;errors.push(message);
      document.dispatchEvent(new CustomEvent('biota:render-error',{detail:message}));
    });
  }
  const renderer=new WebGPURenderer({canvas,trackTimestamp:timeGPU && features.includes('timestamp-query'),alpha:false,antialias:true,samples:4,forceWebGL:compatibility,device,powerPreference:'high-performance'});
  const releaseShadowVariants=separateCutoutShadows(renderer);
  const releaseErrorCapture=captureThreeRenderErrors(message=>{
    errors.push(message);document.dispatchEvent(new CustomEvent('biota:render-error',{detail:message}));
  });
  const dispose=renderer.dispose.bind(renderer);
  let releaseShadowUniformNames: (() => void) | undefined;
  renderer.dispose=()=>{releaseShadowUniformNames?.();releaseShadowVariants();releaseErrorCapture();dispose();};
  renderer.onDeviceLost=info=>{errors.push(`Device lost: ${info.message}`);document.dispatchEvent(new CustomEvent('biota:device-lost',{detail:info.message}));};
  try{await renderer.init();}catch(error){releaseErrorCapture();throw error;}
  const backend=(renderer.backend as typeof renderer.backend & {isWebGPUBackend?:boolean}).isWebGPUBackend?'webgpu':'webgl';
  if(!compatibility&&backend!=='webgpu'){renderer.dispose();throw new Error('Three.js selected WebGL. The WebGPU benchmark refuses an implicit backend fallback.');}
  if(backend==='webgpu')releaseShadowUniformNames=stabilizeShadowInstanceUniforms(renderer);
  if(backend==='webgl') {
    const gl=canvas.getContext('webgl2');
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    if(gl&&ext)adapterInfo={vendor:String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)),description:String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))};
  }
  renderer.outputColorSpace=SRGBColorSpace;
  renderer.toneMapping=ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=PCFShadowMap;
  renderer.setPixelRatio(1);
  return {renderer,backend,adapter:adapterInfo,features,limits,waitForSubmission:()=>device?.queue.onSubmittedWorkDone()??Promise.resolve(),validateStartup:work=>validateGraphicsStartup(device,errors,work)};
}
