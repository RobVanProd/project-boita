import { Color, DirectionalLight, FogExp2, HemisphereLight, Scene, Vector3, type PerspectiveCamera } from 'three';
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { CameraBoundCSMShadowNode } from '../renderer/shadow-camera';
import { cameraPosition, color, float, mix, mx_noise_float, normalize, positionWorld, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { EnvironmentState, Weather } from '../core/types';
import { getRenderProfile } from '../renderer/render-profile';

export const WEATHER = {
  sunset:{ name:'Golden hour',sun:[-0.68,0.23,-0.69],intensity:3.1,sky:1.0,skyRadiance:0.34,fill:0.50,exposure:0.95,turbidity:3.0,rayleigh:2.0,fog:'#c9c3b3',density:0.0010,cloud:0.32,wetness:0,wind:0.7 },
  noon:{ name:'Clear noon',sun:[-0.38,0.81,-0.44],intensity:3.8,sky:1.1,skyRadiance:0.38,fill:0.52,exposure:0.92,turbidity:2.5,rayleigh:2.1,fog:'#afc8d1',density:0.00085,cloud:0.22,wetness:0,wind:0.5 },
  overcast:{ name:'Overcast',sun:[-0.38,0.70,-0.44],intensity:0.45,sky:1.2,skyRadiance:0.30,fill:0.65,exposure:1.0,turbidity:9,rayleigh:0.65,fog:'#b2bcbc',density:0.0020,cloud:0.88,wetness:0,wind:0.9 },
  wet:{ name:'After the rain',sun:[-0.62,0.35,-0.69],intensity:2.4,sky:1.1,skyRadiance:0.34,fill:0.52,exposure:1.0,turbidity:5.6,rayleigh:1.4,fog:'#b4c5c8',density:0.0016,cloud:0.60,wetness:0.85,wind:0.8 },
} as const;

export class Atmosphere {
  readonly sun = new DirectionalLight('#fff0d7', 3.1);
  readonly hemisphere = new HemisphereLight('#b5d0e4','#454332',0.65);
  readonly sky = new SkyMesh();
  readonly state:EnvironmentState = {time:24,delta:0,weather:'sunset',wind:0.7,wetness:0,sunDirection:new Vector3(-0.68,0.23,-0.69).normalize()};
  private readonly cloud=uniform(0.32);
  private readonly cloudTime=uniform(0);
  private readonly cloudTint=uniform(new Color('#e5d6c0'));
  // Preetham's artistic output is calibrated before the shared sky/IBL capture,
  // so the background and reflections retain color through the single ACES pass.
  readonly skyRadiance=uniform(0.34);
  private readonly fog: FogExp2;
  private readonly pmrem: PMREMGenerator;
  private environmentRT:ReturnType<PMREMGenerator['fromScene']>|null=null;
  private weatherVersion=0;
  private targetWetness=0;
  readonly csm:CameraBoundCSMShadowNode;
  constructor(private scene:Scene,private renderer:WebGPURenderer,camera:PerspectiveCamera,profile=getRenderProfile('high')) {
    this.sky.scale.setScalar(450000);
    this.sky.material.fog=false;
    this.sky.name='shared-atmospheric-sky';this.sky.frustumCulled=false;
    const original=this.sky.material.colorNode!;
    const direction=normalize(positionWorld.sub(cameraPosition));
    // The projection clamp lies below the fully transparent horizon region.
    // A clamp at .12 stretched one noise value into visible vertical columns.
    const sample=direction.xz.div(direction.y.max(0.015)).mul(1.1).add(vec3(this.cloudTime.mul(0.001),0,0).xz);
    const n=mx_noise_float(sample).mul(0.58).add(mx_noise_float(sample.mul(2.3)).mul(0.28)).add(mx_noise_float(sample.mul(5.1)).mul(0.14));
    const cloudThreshold=float(0.72).sub(this.cloud.mul(0.55));
    const clouds=smoothstep(cloudThreshold,cloudThreshold.add(0.15),n.mul(0.5).add(0.5)).mul(smoothstep(0.035,0.16,direction.y));
    const cloudLight=this.cloudTint.mul(n.mul(0.22).add(0.72));
    this.sky.material.colorNode=vec4(mix(original.rgb.mul(this.skyRadiance),cloudLight,clouds.mul(0.90)),1);
    this.scene.add(this.sky);
    this.sun.position.copy(this.state.sunDirection).multiplyScalar(180);this.sun.target.position.set(-25,0,0);
    this.sun.castShadow=true;this.sun.shadow.mapSize.set(profile.shadowMapSize,profile.shadowMapSize);this.sun.shadow.bias=-0.00012;this.sun.shadow.normalBias=0.065;
    this.sun.shadow.camera.near=0.5;this.sun.shadow.camera.far=700;
    this.csm=new CameraBoundCSMShadowNode(this.sun,camera,{cascades:profile.shadowCascades,maxFar:profile.shadowMaxFar,mode:'practical',lightMargin:100});this.csm.fade=true;
    this.sun.shadow.shadowNode=this.csm;
    this.scene.add(this.sun,this.sun.target,this.hemisphere);
    this.fog=new FogExp2('#d1bca4',0.001);this.scene.fog=this.fog;
    this.pmrem=new PMREMGenerator(renderer);
  }
  async setWeather(weather:Weather) {
    const v=WEATHER[weather];this.state.weather=weather;this.targetWetness=v.wetness;this.state.wind=v.wind;
    this.state.sunDirection.set(v.sun[0],v.sun[1],v.sun[2]).normalize();
    this.sun.position.copy(this.state.sunDirection).multiplyScalar(200).add(this.sun.target.position);
    this.sun.color.set(weather==='sunset'?'#ffd19b':weather==='noon'?'#fff6e7':'#e5e7e4');this.sun.intensity=v.intensity;
    this.hemisphere.intensity=v.fill;this.hemisphere.color.set(weather==='sunset'?'#a0bed8':'#bbd1e0');
    this.sky.sunPosition.value.copy(this.state.sunDirection).multiplyScalar(450000);
    this.sky.turbidity.value=v.turbidity;this.sky.rayleigh.value=v.rayleigh;this.sky.mieCoefficient.value=0.005;this.sky.mieDirectionalG.value=0.79;
    this.cloud.value=v.cloud;this.cloudTint.value.set(weather==='sunset'?'#e9d6bd':'#c4ccce');
    this.skyRadiance.value=v.skyRadiance;
    this.fog.color.set(v.fog);this.fog.density=v.density;
    this.renderer.toneMappingExposure=v.exposure;
    this.scene.environmentIntensity=v.sky;
    const version=++this.weatherVersion;
    const capture=new Scene();const sky=this.sky.clone();capture.add(sky);
    const target=this.pmrem.fromScene(capture,0,0.1,500000);
    if(version!==this.weatherVersion){target.dispose();return;}
    const old=this.environmentRT;this.environmentRT=target;this.scene.environment=target.texture;old?.dispose();
  }
  update(time:number,delta:number) {
    this.state.time=time;this.state.delta=delta;this.cloudTime.value=time;
    // The weather preset sets the target; surface drying evolves continuously in simulation time.
    const rate=this.targetWetness>this.state.wetness?0.7:0.035;
    this.state.wetness+=(this.targetWetness-this.state.wetness)*(1-Math.exp(-delta*rate));
  }
  setWetnessImmediate(){this.state.wetness=this.targetWetness;}
}
