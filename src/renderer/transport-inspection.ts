import Color4 from 'three/src/renderers/common/Color4.js';
import { DataUtils, HalfFloatType, LinearSRGBColorSpace, RenderTarget, Vector2, PerspectiveCamera, Mesh, type Material, type Scene } from 'three';
import { PostProcessing, type Node, type WebGPURenderer } from 'three/webgpu';
import { diffuseColor, emissive, float, mrt, output, positionWorld, roughness, renderGroup, screenUV, sRGBTransferOETF, texture, transformedNormalWorld, uniform, vec3, vec4 } from 'three/tsl';
import type { CoastalIrradiance } from '../atmosphere/irradiance';
import { baseAlbedo, directLight, localDiffuse, pbrCoverage, reflectedEnvironment } from './transport-channels';

export const TRANSPORT_VIEWS=['beauty-linear','albedo','normals','roughness','direct','indirect','visibility','reflections','emission','coverage','beauty-opaque'] as const;
export type TransportView=typeof TRANSPORT_VIEWS[number];
export function isTransportView(value:unknown):value is TransportView {
  return TRANSPORT_VIEWS.some(view=>view===value);
}

/** Unjittered, scene-linear material readback. AOVs retain the actual normal maps,
 * cutouts and deformation of the production materials; alpha marks BSDF coverage. */
export class TransportInspection {
  private target = new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:true,samples:0,count:2});
  private mode=uniform(0,'int').setGroup(renderGroup);
  private attachment:ReturnType<typeof mrt>;
  private presentation:PostProcessing;
  private size = new Vector2();
  // Three r181 includes camera.id in the NodeBuilder cache key, but omits the
  // active MRT. Give diagnostics a stable camera ID of their own so ordinary
  // MeshStandardMaterial draws cannot reuse a compiled beauty-only shader.
  private inspectionCamera=new PerspectiveCamera();
  constructor(private renderer:WebGPURenderer,private scene:Scene,private camera:PerspectiveCamera,field?:CoastalIrradiance) {
    this.target.texture.name='output';
    this.target.textures[1].name='surfaceChannel';
    for(const t of this.target.textures)t.colorSpace=LinearSRGBColorSpace;
    const visibility=field?.sampleNodes(positionWorld,transformedNormalWorld).visibility??float(1);
    const values:Record<TransportView,Node>={'beauty-linear':output,'beauty-opaque':output,albedo:baseAlbedo,normals:transformedNormalWorld,
      roughness:vec3(roughness),direct:directLight,indirect:localDiffuse,visibility:vec3(visibility),
      reflections:reflectedEnvironment,emission:emissive,coverage:vec3(pbrCoverage)};
    // r181 keys cached render objects by framebuffer layout. Keep one graph
    // for this target and select the buffer by uniform when consecutive reads
    // ask for different terms of exactly the same frame.
    let selected:Node=output;
    for(let i=1;i<TRANSPORT_VIEWS.length;i++){
      const rgb=values[TRANSPORT_VIEWS[i]];
      selected=this.mode.equal(i).select(vec4(rgb.rgb.mul(pbrCoverage),pbrCoverage.mul(diffuseColor.a)),selected);
    }
    this.attachment=mrt({output,surfaceChannel:selected});this.attachment.name='Biota surface inspection';
    this.presentation=new PostProcessing(renderer);
  }
  private draw(view:TransportView) {
    const r=this.renderer;
    r.getDrawingBufferSize(this.size);this.target.setSize(this.size.x,this.size.y);
    const oldTarget=r.getRenderTarget(),oldMrt=r.getMRT(),fog=this.scene.fog,fogNode=this.scene.fogNode;
    const hidden:Material[]=[];
    if(view!=='beauty-linear')this.scene.traverseVisible(object=>{
      if(!(object instanceof Mesh))return;
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        if(material.visible && material.transparent){hidden.push(material);material.visible=false;}
      }
    });
    this.inspectionCamera.copy(this.camera,false);
    const clear=r.getClearColor(new Color4()),alpha=r.getClearAlpha();
    try {
      this.scene.fog=null;this.scene.fogNode=null;this.mode.value=TRANSPORT_VIEWS.indexOf(view);
      r.setClearColor(0,0);r.setRenderTarget(this.target);r.setMRT(this.attachment);r.render(this.scene,this.inspectionCamera);
    } finally {
      for(const material of hidden)material.visible=true;
      r.setRenderTarget(oldTarget);r.setMRT(oldMrt);r.setClearColor(clear,alpha);this.scene.fog=fog;this.scene.fogNode=fogNode;
    }
  }
  private displayed:TransportView|null=null;
  display(view:TransportView) {
    this.draw(view);
    if(this.displayed!==view) {
      const color=texture(this.target.textures[view==='beauty-linear'?0:1],screenUV);
      this.presentation.outputColorTransform=!['normals','roughness','visibility','coverage','albedo'].includes(view);
      this.presentation.outputNode=view==='normals'?vec4(color.rgb.mul(.5).add(.5).mul(color.a),1):
        view==='albedo'?vec4(sRGBTransferOETF(color.rgb),1):vec4(color.rgb,1);
      this.presentation.needsUpdate=true;this.displayed=view;
    }
    this.presentation.render();
  }
  async read(view:TransportView) {
    this.draw(view);
    return readLinearTarget(this.renderer,this.target,view==='beauty-linear'?0:1);
  }
  dispose(){this.target.dispose();this.presentation.dispose();}
}

export async function readLinearTarget(renderer:WebGPURenderer,target:RenderTarget,index=0){
    const {width,height}=target;
    const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,width,height,index);
    const data=new Float32Array(width*height*4);
    const packed=width*4, stride=height>1?(pixels.length-packed)/(height-1):packed;
    if(!Number.isInteger(stride)||stride<packed)throw Error('Unexpected transport readback row layout.');
    for(let y=0;y<height;y++)for(let x=0;x<packed;x++){
      const value=pixels[y*stride+x];
      data[y*packed+x]=pixels instanceof Uint16Array?DataUtils.fromHalfFloat(value):value;
    }
    return {width,height,channels:4,space:'linear-sRGB',rowOrder:'top-down',data};
  }
