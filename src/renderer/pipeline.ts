import type { WindshieldReflections } from '../atmosphere/windshield-reflections';
import { validateTemporalVisibility } from './temporal-visibility';
import type { TrafficReflections } from '../atmosphere/traffic-reflections';
import { Mesh, type Object3D, type RenderTarget, Vector2, Matrix4, type PerspectiveCamera, type Scene } from 'three';
import { PostProcessing, type TextureNode, type WebGPURenderer } from 'three/webgpu';
import { diffuseResponse, transportAttachment, installTransportChannels } from './transport-channels';
import { TransportInspection, readLinearTarget, type TransportView } from './transport-inspection';
import type { CoastalIrradiance } from '../atmosphere/irradiance';
import { mrt, normalView, output, pass, rtt, vec3, vec4, velocity } from 'three/tsl';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { getRenderProfile, type RenderQuality } from './render-profile';

// r181 exposes the accumulated frame target and the unjittered motion lens at runtime.
type TemporalResolve = ReturnType<typeof traa> & { _historyRenderTarget:RenderTarget; _originalProjectionMatrix:Matrix4 };

export type { RenderQuality } from './render-profile';
export class ImagePipeline {
  private post:PostProcessing;
  private scenePass!:ReturnType<typeof pass>;
  private disposables:{dispose:()=>void}[]=[];
  private litTarget:ReturnType<typeof rtt>|null=null;
  private temporal:TemporalResolve|null=null;
  private reseedHistory=false;
  private screenLight:ReturnType<typeof ssgi>|null=null;
  private targetSize=new Vector2();
  private readonly motionLens=new Matrix4();
  private donorTarget:ReturnType<typeof rtt>|null=null;
  private inspector?:TransportInspection;
  private readonly releaseChannels:()=>void;
  transportView:TransportView|null=null;
  private prepareReflections(){
    this.trafficReflections?.prepare(this.camera);
    this.windshieldReflections?.prepare(this.camera);
  }
  readTransport(view:TransportView){this.prepareReflections();this.skyLens?.copy(this.camera.projectionMatrix);return this.inspection().read(view);}
  private compositeReader?:PostProcessing;
  /** Read the production SSGI composition before bloom, display transfer or temporal
   * resolve. The private fixture runs a fixed camera; bypass atmospheric attenuation
   * to match its surface-radiance Cycles AOV. Average the live stochastic estimator. */
  async readComposite(){
    if(!this.litTarget)return this.readTransport('beauty-linear');
    this.prepareReflections();
    this.skyLens?.copy(this.camera.projectionMatrix);
    const fog=this.scene.fog,fogNode=this.scene.fogNode;
    const reader=this.compositeReader??=new PostProcessing(this.renderer,this.litTarget);
    reader.outputColorTransform=false;
    const size=this.renderer.getDrawingBufferSize(this.targetSize);
    this.litTarget.setSize(size.x,size.y);this.donorTarget?.setSize(size.x,size.y);
    const gi=this.screenLight;
    const originalUpdate=gi?.updateBefore;
    let phase=0;
    if(gi&&originalUpdate)gi.updateBefore=function(frame){
      // The r181 estimator cycles through six azimuths and four offsets. Give
      // reference readback a repeatable 12-frame cycle independent of wall time.
      const fixed=Object.create(frame) as typeof frame;
      fixed.frameId=phase;
      return originalUpdate.call(this,fixed);
    };
    try{
      this.scene.fog=null;this.scene.fogNode=null;
      let sample:Awaited<ReturnType<typeof readLinearTarget>>|undefined;
      const samples=this.screenGI==='off'?1:12;
      for(let frame=0;frame<samples;frame++){
        phase=frame;
        // ScenePass is updated once per animation frame. Await a fresh epoch
        // even when the previous readback finished within a single refresh.
        await new Promise<void>(done=>requestAnimationFrame(()=>done()));
        this.withMotionLens(()=>reader.render());
        const next=await readLinearTarget(this.renderer,this.litTarget.renderTarget!);
        if(!sample)sample=next;
        else for(let i=0;i<next.data.length;i++)sample.data[i]+=next.data[i];
      }
      for(let i=0;i<sample!.data.length;i++)sample!.data[i]/=samples;
      return {...sample!,samples};
    }finally{if(gi&&originalUpdate)gi.updateBefore=originalUpdate;this.scene.fog=fog;this.scene.fogNode=fogNode;}
  }
  private inspection(){return this.inspector??=new TransportInspection(this.renderer,this.scene,this.camera,this.field);}
  constructor(private renderer:WebGPURenderer,private scene:Scene,private camera:PerspectiveCamera,public quality:RenderQuality='high',public diagnostic=false,private skyLens?:Matrix4,private field?:CoastalIrradiance,private screenGI:'on'|'off'|'legacy'='on',private trafficReflections?:TrafficReflections,private windshieldReflections?:WindshieldReflections) {
    this.releaseChannels=installTransportChannels(renderer);
    this.post=new PostProcessing(renderer);this.configure();
  }
  private configure() {
    const profile=getRenderProfile(this.quality);
    // PassNode.setup reads constructor options and otherwise restores renderer.samples.
    const scenePass=pass(this.scene,this.camera,{samples:profile.samples});
    this.scenePass=scenePass;
    const sceneColor=scenePass.getTextureNode('output');
    const sceneDepth=scenePass.getTextureNode('depth');
    this.disposables.push(scenePass);
    if(profile.temporalAA) {
      if(this.screenGI==='legacy')scenePass.setMRT(mrt({output,normal:normalView,velocity}));
      else scenePass.setMRT(mrt({output,normal:vec4(normalView,diffuseResponse.r),
        velocity:vec4(velocity.xy,diffuseResponse.g,diffuseResponse.b),transport:transportAttachment(output)}));
      // Temporal resolve owns antialiasing; MSAA would make MRT depth history ambiguous.
      scenePass.renderTarget.samples=0;
      const normal=scenePass.getTextureNode('normal');
      const motion=scenePass.getTextureNode('velocity');
      this.renderer.getDrawingBufferSize(this.targetSize);
      const transport=this.screenGI==='legacy'?null:scenePass.getTextureNode('transport');
      // The camera sees mixed diffuse and glossy radiance. Limit the donor
      // to the measured outgoing diffuse fraction; sky and mirrors contribute zero.
      if(transport){
        this.donorTarget=rtt(vec4(sceneColor.rgb.mul(transport.a),1),this.targetSize.x,this.targetSize.y);
        this.disposables.push(this.donorTarget);
      }
      const gi=ssgi(this.donorTarget??sceneColor,sceneDepth,normal,this.camera);
      this.screenLight=gi;
      gi.sliceCount.value=2;gi.stepCount.value=8;gi.radius.value=this.screenGI==='legacy'?3.2:1.25;gi.giIntensity.value=1.0;gi.aoIntensity.value=this.screenGI==='legacy'?.7:1;gi.thickness.value=0.5;
      gi.useTemporalFiltering=true;
      // Replace only diffuse indirect light in the sampled solid angle. Direct sun,
      // emission and clearcoat remain in the beauty term. GI.rgb already carries
      // the occupied-angle fraction; a second multiplication would bias the bounce.
      const albedo=vec3(normal.a,motion.z,motion.w);
      const light=this.screenGI==='off'?sceneColor:transport?vec4(sceneColor.rgb.sub(transport.rgb.mul(gi.a.oneMinus())).add(gi.rgb.mul(albedo)).max(0),sceneColor.a):
        vec4(sceneColor.rgb.mul(gi.a).add(gi.rgb),sceneColor.a);
      // r181 TRAA reads beauty dimensions before an auto-sized RTT's first update.
      // Supply explicit physical dimensions so its first history copy is valid.
      this.renderer.getDrawingBufferSize(this.targetSize);
      this.litTarget=rtt(light,this.targetSize.x,this.targetSize.y);
      const temporal=traa(this.litTarget,sceneDepth,motion,this.camera);
      const priorMotion = scenePass.getPreviousTextureNode('velocity') as TextureNode;
      validateTemporalVisibility(temporal,this.camera,priorMotion);
      // PassNode disposes its attached targets; release the other ping-pong
      // texture as well when the quality profile or the whole renderer changes.
      this.disposables.push({dispose:()=>scenePass.getPreviousTexture('velocity').dispose()});
      this.temporal=temporal as TemporalResolve;
      // Materials can survive a quality switch. Keep their lens uniform valid
      // when a new temporal resolve takes ownership of jitter.
      this.temporal._originalProjectionMatrix=this.motionLens;
      const history=this.temporal._historyRenderTarget, beauty=this.litTarget.renderTarget;
      const updateTemporal=temporal.updateBefore.bind(temporal);
      temporal.updateBefore=frame=>{
        if(this.reseedHistory) {
          // The current beauty is available at this point in the post graph. Reuse
          // its storage so bloom and presentation retain live GPU texture bindings.
          if(beauty && history.width===beauty.width && history.height===beauty.height) {
            this.renderer.copyTextureToTexture(beauty.texture,history.texture);
          }
          this.reseedHistory=false;
        }
        return updateTemporal(frame);
      };
      this.disposables.push(this.litTarget);
      this.disposables.push(gi,temporal);
      if(this.diagnostic)this.post.outputNode=temporal;
      else {
        const highlights=bloom(temporal,0.08,0.22,1.7);
        this.post.outputNode=temporal.add(highlights);this.disposables.push(highlights);
      }
    } else {
      // Water copies opaque depth for refraction. WebGPU requires matching
      // sample counts for that copy, so filter edges after the single-sample pass.
      this.post.outputNode=fxaa(sceneColor);
    }
  }
  // VelocityNode.setup chooses its lens when the material first compiles. Supply
  // TRAA's stable, unjittered matrix even during the first lazy draw and raw tour
  // preparation; both can create scene-pass variants before a temporal callback.
  private withMotionLens(draw:()=>void) {
    if (!this.temporal) {draw();return;}
    const previous=velocity.projectionMatrix, lens=this.temporal._originalProjectionMatrix;
    lens.copy(this.camera.projectionMatrix);
    velocity.setProjectionMatrix(lens);
    try {draw();} finally {velocity.setProjectionMatrix(previous);}
  }
  render(){
    this.prepareReflections();
    this.skyLens?.copy(this.camera.projectionMatrix);
    if(this.transportView){this.inspection().display(this.transportView);return;}
    if(this.litTarget){
      const size=this.renderer.getDrawingBufferSize(new Vector2());
      if(!size.equals(this.targetSize)){this.targetSize.copy(size);this.litTarget.setSize(size.x,size.y);this.donorTarget?.setSize(size.x,size.y);}
    }
    this.withMotionLens(()=>this.post.render());
  }
  /** Prepare the real tour render targets offscreen. The fleet can enter a camera
   * frustum at different times depending on when the user starts the tour. */
  prepareCameraViews(poses: readonly ((camera:PerspectiveCamera)=>void)[], fleet?:{
    root:Object3D; warmSurfaces:boolean; warmWetDonors:boolean;
  }) {
    const renderer=this.renderer, camera=this.camera;
    const target=renderer.getRenderTarget(), mrtNode=renderer.getMRT();
    const position=camera.position.clone(), rotation=camera.quaternion.clone();
    const parts=new Set<Mesh>();
    fleet?.root.traverse(object=>{
      if(object.userData.cityVehicleId) object.traverseVisible(part=>{
        if(part instanceof Mesh && part.layers.test(camera.layers)) parts.add(part);
      });
    });
    const unculled=fleet?.warmSurfaces ? [...parts].filter(part=>part.frustumCulled) : [];
    try {
      renderer.setRenderTarget(this.scenePass.renderTarget);
      renderer.setMRT(this.scenePass.getMRT());
      for(const [index,apply] of poses.entries()){
        apply(camera);camera.updateMatrixWorld(true);
        if(index===0 && fleet?.warmWetDonors) this.trafficReflections?.prepareTraffic(camera,parts);
        if(index===0) for(const part of unculled) part.frustumCulled=false;
        this.withMotionLens(()=>renderer.render(this.scene,camera));
        if(index===0) for(const part of unculled) part.frustumCulled=true;
      }
    } finally {
      for(const part of unculled) part.frustumCulled=true;
      renderer.setRenderTarget(target);renderer.setMRT(mrtNode);
      camera.position.copy(position);camera.quaternion.copy(rotation);camera.updateMatrixWorld(true);
      this.resetHistory();
    }
  }
  resetHistory(){
    this.reseedHistory=true;
  }
  setQuality(quality:RenderQuality){
    if(quality===this.quality)return;
    this.clearPasses();this.quality=quality;this.post=new PostProcessing(this.renderer);this.configure();
  }
  dispose(){this.windshieldReflections?.dispose();this.trafficReflections?.dispose();this.releaseChannels();this.inspector?.dispose();this.clearPasses();}
  private clearPasses(){this.screenLight=null;this.compositeReader?.dispose();this.compositeReader=undefined;this.donorTarget=null;for(const item of this.disposables)item.dispose();this.disposables=[];this.litTarget=null;this.temporal=null;this.post.dispose();}
}
