import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import type { AdapterInfoEvidence, BackendEvidence } from '../tools/validation';

export interface RendererContext extends BackendEvidence {
  renderer:WebGPURenderer;
  features:string[];
  limits:Record<string,number>;
}

/** Own the adapter and pass its exact device to Three: metadata cannot refer to a different GPU. */
export async function createRenderer(canvas:HTMLCanvasElement,compatibility:boolean,errors:string[]):Promise<RendererContext> {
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
    device=await adapter.requestDevice({requiredFeatures:supported});
    features=Array.from(device.features).sort();
    limits={};
    for(const key of Object.getOwnPropertyNames(Object.getPrototypeOf(device.limits))) {
      const value=device.limits[key as keyof GPUSupportedLimits];
      if(typeof value==='number')limits[key]=value;
    }
    device.addEventListener('uncapturederror',e=>{errors.push(`WebGPU: ${e.error.message}`);});
  }
  const renderer=new WebGPURenderer({canvas,alpha:false,antialias:true,samples:4,forceWebGL:compatibility,device,powerPreference:'high-performance'});
  renderer.onDeviceLost=info=>{errors.push(`Device lost: ${info.message}`);document.dispatchEvent(new CustomEvent('biota:device-lost',{detail:info.message}));};
  await renderer.init();
  const backend=(renderer.backend as typeof renderer.backend & {isWebGPUBackend?:boolean}).isWebGPUBackend?'webgpu':'webgl';
  if(!compatibility&&backend!=='webgpu'){renderer.dispose();throw new Error('Three.js selected WebGL. The WebGPU benchmark refuses an implicit backend fallback.');}
  if(backend==='webgl') {
    const gl=canvas.getContext('webgl2');
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    if(gl&&ext)adapterInfo={vendor:String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL)),description:String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))};
  }
  renderer.outputColorSpace=SRGBColorSpace;
  renderer.toneMapping=ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=PCFShadowMap;
  renderer.setPixelRatio(1);
  return {renderer,backend,adapter:adapterInfo,features,limits};
}
