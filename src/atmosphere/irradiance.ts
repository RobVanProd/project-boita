import { Color, Data3DTexture, LinearFilter, Material, Mesh, RGBAFormat, Texture, Vector3, type Object3D } from 'three';
import { diffuseColor, float, mix, normalWorld, pmremTexture, positionWorld, smoothstep, texture3D, uniform, vec3 } from 'three/tsl';
import type { LightingModel, Node, NodeBuilder, NodeMaterial } from 'three/webgpu';
import type { Weather } from '../core/types';
import { SKY_SUPPORT_WEIGHT, readSkyVisibility, PROBE_COUNT, PROBE_ORIGIN, PROBE_SPACING, PROBE_TEXELS, PROBE_WEATHER, readProbeTransfer, texelIndex, TRANSFER_BYTES, unpackTransfer } from './irradiance-format';

export const IRRADIANCE_URL = '/assets/lighting/coastal-irradiance.bin.gz';
type Factory = (this:NodeMaterial,...args:unknown[])=>LightingModel;
type HookedMaterial = Material & {isMeshStandardMaterial?:boolean;isMeshPhysicalNodeMaterial?:boolean;isMeshStandardNodeMaterial?:boolean;setupLightingModel?:Factory};
const lut=Float32Array.from({length:256},(_,i)=>unpackTransfer(i));

export class CoastalIrradiance {
  readonly bounds = {min:[...PROBE_ORIGIN],max:PROBE_ORIGIN.map((n,i)=>n+PROBE_SPACING[i]*(PROBE_COUNT[i]-1))};
  readonly available:boolean;
  private readonly skyRadiance=pmremTexture(new Texture());
  setSkyEnvironment(environment:Texture){this.skyRadiance.value=environment;}
  private readonly bound = new WeakSet<Material>();
  private readonly map:Data3DTexture;
  private readonly scale = uniform(new Vector3());
  private readonly payload:Uint8Array;
  private readonly packed:Uint8Array;
  private readonly sky?:Uint8Array;
  private readonly banks:number;
  private lastLighting='';
  private cloudSource?: (x:number,y:number,z:number)=>number;
  constructor(bytes?:Uint8Array,conditionSky=true) {
    this.available=bytes!==undefined;
    this.payload=bytes?readProbeTransfer(bytes):new Uint8Array();
    this.sky=bytes&&conditionSky?readSkyVisibility(bytes):undefined;
    this.banks=this.sky?8:6;
    const [x,y,z]=PROBE_COUNT;
    this.packed=new Uint8Array(this.available?x*y*z*this.banks*4:4);
    this.map=new Data3DTexture(this.packed,this.available?x:1,this.available?this.banks*y:1,this.available?z:1);
    this.map.name='Static coastal diffuse transport';
    this.map.format=RGBAFormat;this.map.minFilter=this.map.magFilter=LinearFilter;this.map.unpackAlignment=1;
    this.map.needsUpdate=true;
  }
  /** sunIntensity is direct normal irradiance; skyE is linear RGB open-sky
   * hemispherical irradiance. The returned field stores first-bounce E in
   * those same units. Multiplication by the receiver's diffuse BRDF happens once. */
  setLighting(weather:Weather,sunColor:Color,sunIntensity:number,skyE:Vector3,sunRatio?:(x:number,y:number,z:number)=>number) {
    if(!this.available)return;
    const lighting=[weather,sunColor.r,sunColor.g,sunColor.b,sunIntensity,skyE.x,skyE.y,skyE.z,Boolean(sunRatio)].join(',');
    if(this.lastLighting===lighting&&this.cloudSource===sunRatio)return;
    const direct=[sunColor.r*sunIntensity,sunColor.g*sunIntensity,sunColor.b*sunIntensity],sky=skyE.toArray();
    const energy=sky.map((s,i)=>Math.max(.00001,s+direct[i]));
    const sunOffset=4+3*PROBE_WEATHER.indexOf(weather);
    // The cloud field changes over hundreds of metres. Interpolate at each
    // local probe for the sunlit first-hit term; the sky term remains separate.
    const [nx,ny,nz]=PROBE_COUNT, slab=nx*ny;
    const ratio=new Float32Array(slab*nz);
    for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
      ratio[x+nx*y+slab*z]=sunRatio?sunRatio(PROBE_ORIGIN[0]+x*PROBE_SPACING[0],
        PROBE_ORIGIN[1]+y*PROBE_SPACING[1],PROBE_ORIGIN[2]+z*PROBE_SPACING[2]):1;
    }
    for(let t=0;t<PROBE_TEXELS;t++){
      const slice=Math.floor(t/(6*slab)),face=Math.floor(t/slab)%6,cell=t%slab;
      const cloud=ratio[cell+slice*slab];
      const i=t*TRANSFER_BYTES,o=4*(cell+(face+this.banks*slice)*slab);
      this.packed[o+3]=this.sky?this.sky[t]:this.payload[i];
      if(this.sky){
        // Put all three positive / negative full-domain lobes into RGB. The
        // diagnostic uses two taps in the same GPU texture as the lighting.
        const bank=6+face%2;
        this.packed[4*(cell+(bank+this.banks*slice)*slab)+Math.floor(face/2)]=this.payload[i];
      }
      for(let c=0;c<3;c++){
        const e=lut[this.payload[i+1+c]]*sky[c]+lut[this.payload[i+sunOffset+c]]*direct[c]*cloud;
        this.packed[o+c]=Math.round(255*Math.sqrt(Math.min(1,Math.max(0,e/energy[c]))));
      }
    }
    this.scale.value.fromArray(energy);this.map.needsUpdate=true;this.lastLighting=lighting;this.cloudSource=sunRatio;
  }
  /** Three hardware-filtered volume taps for any point and unit world normal.
   * Axis-squared weights sum to one; the outer cell fades into the global environment. */
  sampleNodes(worldPosition:Node=positionWorld,worldNormal:Node=normalWorld,forSky=false) {
    if(!this.available)return {visibility:float(1),bounceIrradiance:vec3(0),sceneryWeight:float(0)};
    const [nx,ny,nz]=PROBE_COUNT;
    const q=worldPosition.sub(vec3(...PROBE_ORIGIN)).div(vec3(...PROBE_SPACING)).toVar();
    const last=vec3(nx-1,ny-1,nz-1);
    const edge=q.min(last.sub(q));
    const sceneryWeight=smoothstep(0,1,edge.x.min(edge.y).min(edge.z)).toVar();
    const uv=q.clamp(vec3(0),last).add(.5).div(vec3(nx,ny,nz)).toVar();
    // Direction inputs already derive from a unit BRDF normal. A zero-length
    // direction has no preferred incident lobe and uses the global sky below.
    const norm2=worldNormal.dot(worldNormal);
    const directional=norm2.greaterThan(1e-12);
    const n=directional.select(worldNormal.div(norm2.max(1e-12).sqrt()),vec3(0,1,0)).toVar();
    // All cells, including the clamped outer slice, sample exact texel-centre
    // coordinates within their bank. No derivative is needed for a one-level volume.
    const tap=(bank:Node)=>texture3D(this.map,vec3(uv.x,uv.y.add(bank).div(this.banks),uv.z)).level(float(0)).toVar();
    const face=(c:Node,base:number)=>c.lessThan(0).select(float(base+1),float(base));
    const x=tap(face(n.x,0)),y=tap(face(n.y,2)),z=tap(face(n.z,4)),w=n.mul(n);
    const active=directional.select(sceneryWeight,float(0));
    let open:Node;
    if(this.sky&&forSky){
      const limit=(c:Node,base:number)=>c.lessThan(0).select(float(SKY_SUPPORT_WEIGHT[base+1]),float(SKY_SUPPORT_WEIGHT[base]));
      const lx=limit(n.x,0).mul(w.x),ly=limit(n.y,2).mul(w.y),lz=limit(n.z,4).mul(w.z);
      const supported=x.a.mul(lx).add(y.a.mul(ly)).add(z.a.mul(lz));
      open=supported.div(lx.add(ly).add(lz).max(.00001)).clamp();
    }else if(this.sky){
      const positive=tap(float(6)),negative=tap(float(7));
      const raw=vec3(n.x.lessThan(0).select(negative.r,positive.r),n.y.lessThan(0).select(negative.g,positive.g),n.z.lessThan(0).select(negative.b,positive.b));
      open=raw.dot(w);
    }else{
      open=x.a.mul(w.x).add(y.a.mul(w.y)).add(z.a.mul(w.z));
    }
    const visibility=mix(1,open,active).toVar();
    const bounceIrradiance=x.rgb.mul(x.rgb).mul(w.x).add(y.rgb.mul(y.rgb).mul(w.y))
      .add(z.rgb.mul(z.rgb).mul(w.z)).mul(this.scale).mul(active).toVar();
    return {visibility,bounceIrradiance,sceneryWeight:active};
  }
  /** Outgoing indirect radiance for a unit-albedo Lambertian surface. The
   * roughest sky PMREM already contains the diffuse convolution divided by pi. */
  diffuseEnvironmentAt(position:Node,normal:Node) {
    const {visibility,bounceIrradiance}=this.sampleNodes(position,normal,true);
    const sky=this.skyRadiance.context({getUV:()=>normal,getTextureLevel:()=>float(1)}).rgb;
    return sky.mul(visibility).add(bounceIrradiance.mul(1/Math.PI));
  }
  /** CPU counterpart for probe inspection. Match hardware trilinear filtering
   * of the packed coefficients, then decode the same signed-axis lobes. */
  sampleAt(position:Vector3,normal:Vector3) {
    const bounceIrradiance=new Vector3(),fallback={visibility:1,skyVisibility:1,bounceIrradiance,sceneryWeight:0};
    if(!this.available)return fallback;
    const q=position.toArray().map((v,i)=>(v-PROBE_ORIGIN[i])/PROBE_SPACING[i]);
    const edge=Math.min(...q,...q.map((v,i)=>PROBE_COUNT[i]-1-v));
    if(edge<=0||normal.lengthSq()<=1e-12)return fallback;
    const u=Math.min(1,edge),sceneryWeight=u*u*(3-2*u),n=normal.clone().normalize().toArray();
    const lo=q.map(Math.floor),fraction=q.map((v,i)=>v-lo[i]);
    let open=0,visibleSky=0,openSky=0;
    for(let axis=0;axis<3;axis++){
      const face=2*axis+(n[axis]<0?1:0),rgba=[0,0,0,0];
      let raw=0;
      for(let z=0;z<=1;z++)for(let y=0;y<=1;y++)for(let x=0;x<=1;x++){
        const weight=(x?fraction[0]:1-fraction[0])*(y?fraction[1]:1-fraction[1])*(z?fraction[2]:1-fraction[2]);
        const source=texelIndex(lo[0]+x,lo[1]+y,lo[2]+z,face);
        const k=4*(source+(this.banks-6)*(lo[2]+z)*PROBE_COUNT[0]*PROBE_COUNT[1]);
        raw+=this.payload[source*TRANSFER_BYTES]/255*weight;
        for(let c=0;c<4;c++)rgba[c]+=this.packed[k+c]/255*weight;
      }
      const weight=n[axis]**2;
      open+=raw*weight;
      const support=SKY_SUPPORT_WEIGHT[face]*weight;
      openSky+=support;visibleSky+=support*rgba[3];
      bounceIrradiance.x+=rgba[0]**2*weight;
      bounceIrradiance.y+=rgba[1]**2*weight;bounceIrradiance.z+=rgba[2]**2*weight;
    }
    bounceIrradiance.multiply(this.scale.value).multiplyScalar(sceneryWeight);
    const skyVisibility=this.sky?Math.min(1,visibleSky/openSky):open;
    return {visibility:1+(open-1)*sceneryWeight,skyVisibility:1+(skyVisibility-1)*sceneryWeight,bounceIrradiance,sceneryWeight};
  }
  /** The renderer copies enumerable PBR hooks when it converts ordinary Three
   * materials. Keep the original object so animated emission and material maps
   * keep their existing owners, and decorate only the model's indirect method. */
  bind(root:Object3D) {
    if(!this.available)return;
    root.traverse(o=>{
      if(!(o instanceof Mesh))return;
      for(const source of (Array.isArray(o.material)?o.material:[o.material]) as HookedMaterial[]){
        if(this.bound.has(source)||(!source.isMeshStandardMaterial&&!source.isMeshStandardNodeMaterial&&!source.isMeshPhysicalNodeMaterial))continue;
        const original=source.setupLightingModel, field=this;
        source.setupLightingModel=function(...args) {
          const factory:Factory=original??Object.getPrototypeOf(this).setupLightingModel;
          const model=factory.apply(this,args);
          const indirect=model.indirect;
          model.indirect=function(builder:NodeBuilder) {
            indirect.call(this,builder);
            const {visibility,bounceIrradiance}=field.sampleNodes(positionWorld,normalWorld,true);
            // r181 constructs this context in LightingContextNode.
            const {reflectedLight,ambientOcclusion}=builder.getContext() as {reflectedLight:{indirectDiffuse:Node};ambientOcclusion:Node};
            const light=reflectedLight.indirectDiffuse;
            light.mulAssign(visibility);
            light.addAssign(bounceIrradiance.mul(diffuseColor.rgb).mul(1/Math.PI).mul(ambientOcclusion));
            const transmission=(this as LightingModel & {sheetTransmittance?:Node}).sheetTransmittance;
            if(transmission) {
              light.addAssign(field.diffuseEnvironmentAt(positionWorld,normalWorld.negate()).mul(transmission));
            }
          };
          return model;
        };
        this.bound.add(source);source.needsUpdate=true;
      }
    });
  }
  dispose(){this.map.dispose();}
}

export async function loadCoastalIrradiance(conditionSky=true) {
  const r=await fetch(IRRADIANCE_URL);
  if(r.status===404 || r.status===410)return new CoastalIrradiance();
  if(!r.ok)throw Error('Coastal irradiance HTTP '+r.status);
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(bytes[0]!==31||bytes[1]!==139)return new CoastalIrradiance(bytes,conditionSky);
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new CoastalIrradiance(new Uint8Array(await new Response(stream).arrayBuffer()),conditionSky);
}
