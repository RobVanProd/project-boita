import { Vector2, type PerspectiveCamera, type Scene } from 'three';
import { PostProcessing, type WebGPURenderer } from 'three/webgpu';
import { mrt, normalView, output, pass, rtt, vec4, velocity } from 'three/tsl';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { getRenderProfile, type RenderQuality } from './render-profile';

export type { RenderQuality } from './render-profile';
export class ImagePipeline {
  private post:PostProcessing;
  private disposables:{dispose:()=>void}[]=[];
  private litTarget:ReturnType<typeof rtt>|null=null;
  private targetSize=new Vector2();
  constructor(private renderer:WebGPURenderer,private scene:Scene,private camera:PerspectiveCamera,public quality:RenderQuality='high',public diagnostic=false) {
    this.post=new PostProcessing(renderer);this.configure();
  }
  private configure() {
    const profile=getRenderProfile(this.quality);
    // PassNode.setup reads constructor options and otherwise restores renderer.samples.
    const scenePass=pass(this.scene,this.camera,{samples:profile.samples});
    const sceneColor=scenePass.getTextureNode('output');
    const sceneDepth=scenePass.getTextureNode('depth');
    this.disposables.push(scenePass);
    if(profile.temporalAA) {
      scenePass.setMRT(mrt({output,normal:normalView,velocity}));
      // Temporal resolve owns antialiasing; MSAA would make MRT depth history ambiguous.
      scenePass.renderTarget.samples=0;
      const normal=scenePass.getTextureNode('normal');
      const motion=scenePass.getTextureNode('velocity');
      const gi=ssgi(sceneColor,sceneDepth,normal,this.camera);
      gi.sliceCount.value=2;gi.stepCount.value=8;gi.radius.value=3.2;gi.giIntensity.value=1.0;gi.aoIntensity.value=0.7;gi.thickness.value=0.5;
      gi.useTemporalFiltering=true;
      const light=vec4(sceneColor.rgb.mul(gi.a).add(gi.rgb),sceneColor.a);
      // r181 TRAA reads beauty dimensions before an auto-sized RTT's first update.
      // Supply explicit physical dimensions so its first history copy is valid.
      this.renderer.getDrawingBufferSize(this.targetSize);
      this.litTarget=rtt(light,this.targetSize.x,this.targetSize.y);
      const temporal=traa(this.litTarget,sceneDepth,motion,this.camera);
      this.disposables.push(this.litTarget);
      this.disposables.push(gi,temporal);
      if(this.diagnostic)this.post.outputNode=temporal;
      else {
        const highlights=bloom(temporal,0.08,0.22,1.7);
        this.post.outputNode=temporal.add(highlights);this.disposables.push(highlights);
      }
    } else {
      // Mobile and inspection retain the authored scene and shared sky lighting.
      // Their single color pass does not require normal/velocity MRT or history.
      scenePass.renderTarget.samples=4;
      this.post.outputNode=sceneColor;
    }
  }
  render(){
    if(this.litTarget){
      const size=this.renderer.getDrawingBufferSize(new Vector2());
      if(!size.equals(this.targetSize)){this.targetSize.copy(size);this.litTarget.setSize(size.x,size.y);}
    }
    this.post.render();
  }
  resetHistory(){this.dispose();this.post=new PostProcessing(this.renderer);this.configure();}
  setQuality(quality:RenderQuality){if(quality!==this.quality){this.quality=quality;this.resetHistory();}}
  dispose(){for(const item of this.disposables)item.dispose();this.disposables=[];this.litTarget=null;this.post.dispose();}
}
