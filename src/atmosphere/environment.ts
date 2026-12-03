import type { CoastalIrradiance } from './irradiance';
import { SkyTransport } from './sky-transport';
import type { RoadsideReflections } from './roadside-reflections';
import skies from '../../assets/skies.json';
import { Matrix4, RepeatWrapping, Texture, TextureLoader, Mesh, DirectionalLight, FogExp2, HemisphereLight, Scene, Vector3, type PerspectiveCamera } from 'three';
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { CameraBoundCSMShadowNode } from '../renderer/shadow-camera';
import { atan, cameraProjectionMatrix, cameraViewMatrix, color, mix, normalize, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec4 } from 'three/tsl';
import type { AssetRecord, EnvironmentState, Weather } from '../core/types';
import { getRenderProfile } from '../renderer/render-profile';

export const WEATHER = {
  night:{ name:'Moonlit road',sun:[-.65,.21,.72],intensity:.09,sky:.60,skyRadiance:.019,fill:.046,exposure:.96,fog:'#161d27',density:.0017,wetness:.08,wind:.32 },
  dusk:{ name:'Last light',sun:[-.42,.10,-.90],intensity:1.24,sky:.96,skyRadiance:.31,fill:.30,exposure:.93,fog:'#b68b7f',density:.0017,wetness:0,wind:.42 },
  sunset:{ name:'Golden hour',sun:[-0.47,0.23,-0.88],intensity:3.45,sky:1.45,skyRadiance:0.34,fill:0.60,exposure:0.95,fog:'#c9c3b3',density:0.0010,wetness:0,wind:0.7 },
  noon:{ name:'Clear noon',sun:[0.84,0.81,-0.36],intensity:3.8,sky:1.1,skyRadiance:0.68,fill:0.46,exposure:0.92,fog:'#afc8d1',density:0.00085,wetness:0,wind:0.5 },
  overcast:{ name:'Overcast',sun:[-0.38,0.70,-0.44],intensity:0.45,sky:1.2,skyRadiance:0.83,fill:0.65,exposure:1.0,fog:'#b2bcbc',density:0.0020,wetness:0,wind:0.9 },
  wet:{ name:'After the rain',sun:[-0.62,0.35,-0.69],intensity:2.4,sky:1.1,skyRadiance:0.68,fill:0.46,exposure:1.0,fog:'#b4c5c8',density:0.0016,wetness:0.85,wind:0.8 },
} as const;

export class Atmosphere {
  readonly skyTransport=new SkyTransport();
  private readonly cloudRatio=(x:number,y:number,z:number)=>this.skyTransport.sunRatioAt(x,y,z);
  readonly sun = new DirectionalLight('#fff0d7', 3.1);
  readonly hemisphere = new HemisphereLight('#b5d0e4','#454332',0.65);
  readonly sky = new SkyMesh();
  readonly state:EnvironmentState = {time:24,delta:0,weather:'sunset',wind:0.7,wetness:0,sunDirection:new Vector3(-0.68,0.23,-0.69).normalize()};
  private readonly skyMap = texture(new Texture());
  private readonly skyTextures = new Map<Weather, Promise<Texture>>();
  private readonly azimuthOffset = uniform(0);
  readonly skyProjection=uniform(new Matrix4());
  private readonly probeSky:Mesh;
  private readonly skyTint = uniform(new Vector3(1, 1, 1));
  readonly skyRadiance = uniform(1);
  private readonly fog: FogExp2;
  private readonly pmrem: PMREMGenerator;
  private environmentRT:ReturnType<PMREMGenerator['fromScene']>|null=null;
  private weatherVersion=0;
  private targetWetness=0;
  readonly csm:CameraBoundCSMShadowNode;
  constructor(private scene:Scene,private renderer:WebGPURenderer,camera:PerspectiveCamera,profile=getRenderProfile('high'),private roadside?:RoadsideReflections,private field?:CoastalIrradiance,private legacySky=false) {
    this.sky.scale.setScalar(450000);
    this.sky.material.fog=false;
    this.sky.name='shared-atmospheric-sky';this.sky.frustumCulled=false;
    // Project directions at infinity. Neither the visible photo nor a captured
    // environment map has a camera position or a time-dependent angular offset.
    const direction=normalize(varying(positionGeometry));
    const view=cameraViewMatrix.mul(vec4(positionGeometry,0));
    const displayClip=this.skyProjection.mul(view);
    this.sky.material.vertexNode=vec4(displayClip.xy,displayClip.w,displayClip.w);
    const u=atan(direction.z,direction.x).div(2*Math.PI).add(this.azimuthOffset);
    const v=direction.y.clamp(0,1).acos().mul(2/Math.PI);
    const radiance=this.skyMap.sample(vec2(u,v)).rgb.mul(3).exp2().sub(1).mul(this.skyRadiance).mul(this.skyTint);
    this.sky.material.colorNode=vec4(mix(color(legacySky?'#4c5044':'#000000'),radiance,smoothstep(-.18,-.012,direction.y)),1);
    // Probe faces have their own 90-degree projection. The display camera's
    // unjittered lens is reserved for the photographed backdrop on screen.
    const probeMaterial=this.sky.material.clone(),probeClip=cameraProjectionMatrix.mul(view);
    probeMaterial.vertexNode=vec4(probeClip.xy,probeClip.w,probeClip.w);
    this.probeSky=new Mesh(this.sky.geometry,probeMaterial);
    this.probeSky.frustumCulled=false;this.probeSky.scale.copy(this.sky.scale);
    this.skyProjection.value.copy(camera.projectionMatrix);
    this.scene.add(this.sky);
    this.sun.position.copy(this.state.sunDirection).multiplyScalar(180);this.sun.target.position.set(-25,0,0);
    this.sun.castShadow=true;this.sun.shadow.mapSize.set(profile.shadowMapSize,profile.shadowMapSize);this.sun.shadow.bias=-0.00012;this.sun.shadow.normalBias=0.065;
    this.sun.shadow.camera.near=0.5;this.sun.shadow.camera.far=700;
    this.csm=new CameraBoundCSMShadowNode(this.sun,camera,{cascades:profile.shadowCascades,maxFar:profile.shadowMaxFar,mode:'practical',lightMargin:100});this.csm.fade=true;
    this.sun.shadow.shadowNode=this.csm;
    if(!legacySky)Object.assign(this.sun,{colorNode:this.skyTransport.sunNode});
    this.scene.add(this.sun,this.sun.target,this.hemisphere);
    this.fog=new FogExp2('#d1bca4',0.001);this.scene.fog=this.fog;if(!legacySky)this.scene.fogNode=this.skyTransport.fogNode;
    this.pmrem=new PMREMGenerator(renderer);
  }
  async setWeather(weather:Weather) {
    const version = ++this.weatherVersion;
    const record = skies[weather], v = WEATHER[weather];
    let pending = this.skyTextures.get(weather);
    if (!pending) {
      pending = new TextureLoader().loadAsync('/' + record.path.replace(/^public\//, ''));
      this.skyTextures.set(weather, pending);
      pending.catch(() => this.skyTextures.delete(weather));
    }
    const panorama = await pending;
    if (version !== this.weatherVersion) return;
    panorama.wrapS = RepeatWrapping;
    panorama.flipY = false;
    panorama.needsUpdate = true;
    this.skyMap.value = panorama;
    this.state.weather=weather;this.targetWetness=v.wetness;this.state.wind=v.wind;
    const azimuth = Math.atan2(v.sun[2], v.sun[0]);
    this.azimuthOffset.value = record.sunU - azimuth / (2 * Math.PI);
    const horizontal = Math.cos(record.elevation);
    this.state.sunDirection.set(horizontal * Math.cos(azimuth), Math.sin(record.elevation), horizontal * Math.sin(azimuth));
    this.skyTint.value.set(1,1,1);
    if(this.legacySky){
      if(weather==='sunset')this.skyTint.value.set(1.13,.98,.80);
      if(weather==='dusk')this.skyTint.value.set(1.7,.7,.59);
      if(weather==='night')this.skyTint.value.set(.43,.63,1);
    }
    this.sun.position.copy(this.state.sunDirection).multiplyScalar(200).add(this.sun.target.position);
    this.sun.color.set(weather==='night'?'#b0c9fb':weather==='dusk'?'#ffa36b':weather==='sunset'?'#ffc58d':weather==='noon'?'#fff6e7':'#e5e7e4');this.sun.intensity=v.intensity;
    this.hemisphere.intensity=this.legacySky?v.fill:0;this.hemisphere.color.set(weather==='sunset'?'#a0bed8':'#bbd1e0');
    this.skyRadiance.value=v.skyRadiance;
    this.fog.color.set(v.fog);this.fog.density=v.density;
    this.renderer.toneMappingExposure=v.exposure;
    this.scene.environmentIntensity=this.legacySky?v.sky:1;
    this.skyTransport.update(weather,v.skyRadiance,this.skyTint.value,this.state.sunDirection,
      new Vector3(this.sun.color.r,this.sun.color.g,this.sun.color.b).multiplyScalar(v.intensity),v.density);
    this.field?.setLighting(weather,this.sun.color,v.intensity,this.skyTransport.skyIrradiance,
      this.legacySky?undefined:this.cloudRatio);

    const capture=new Scene();capture.add(this.probeSky);
    const target=this.pmrem.fromScene(capture,0,0.1,500000);
    if(version!==this.weatherVersion){target.dispose();return;}
    const old=this.environmentRT;this.environmentRT=target;this.scene.environment=target.texture;this.field?.setSkyEnvironment(target.texture);
    this.roadside?.refresh(this.pmrem,this.probeSky,target.texture,this.sun,this.hemisphere,weather==='night',this.legacySky?undefined:this.skyTransport.skyIrradiance);old?.dispose();
  }
  update(time:number,delta:number) {
    this.state.time=time;this.state.delta=delta;
    // The weather preset sets the target; surface drying evolves continuously in simulation time.
    const rate=this.targetWetness>this.state.wetness?0.7:0.035;
    this.state.wetness+=(this.targetWetness-this.state.wetness)*(1-Math.exp(-delta*rate));
  }
  get reflectedLightField(){return this.legacySky?undefined:this.field;}
  get skyAsset():AssetRecord {
    const source=skies[this.state.weather];
    return {id:source.id,kind:'sky',source:source.source,license:source.license,version:source.sha256,seed:0};
  }
  setWetnessImmediate(){this.state.wetness=this.targetWetness;}
}
