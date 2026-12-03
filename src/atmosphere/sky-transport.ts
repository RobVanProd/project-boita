import { DataTexture, RedFormat, LinearFilter, Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { Fn, If, cameraPosition, exp, float, fog, mix, positionWorld, smoothstep, texture, uniform, uniformArray, uint, vec2, vec3 } from 'three/tsl';
import transfer from '../../assets/sky-transport.json';
import type { Weather } from '../core/types';

/** All samples come from the same decoded sky that the camera and PMREM see. */
export class SkyTransport {
  private cloud=new DataTexture(new Uint8Array(33*33).fill(128),33,33,RedFormat);
  private direction=uniform(new Vector3(0,1,0));
  private sunRGB=uniform(new Vector3(1,1,1));
  private extinction=uniform(0);
  private horizon=Array.from({length:8},()=>uniform(new Vector3()));
  private downwardCoefficients=Array.from({length:15},()=>new Vector3());
  private downwardAirlight=uniformArray(this.downwardCoefficients);
  readonly skyIrradiance=new Vector3();
  readonly sunNode;
  readonly fogNode;
  constructor(){
    // Half float is linearly filterable on baseline WebGPU; encode the bounded
    // irradiance ratio in UNORM8 instead to avoid float32 filtering requirements.
    this.cloud.minFilter=this.cloud.magFilter=LinearFilter;this.cloud.unpackAlignment=1;
    const ground=positionWorld.xz.sub(this.direction.xz.mul(positionWorld.y.div(this.direction.y.max(.05))));
    const uv=ground.div(100).add(16.5).div(33).clamp(.5/33,32.5/33);
    this.sunNode=this.sunRGB.mul(texture(this.cloud,uv).r.mul(2));
    const view=positionWorld.sub(cameraPosition), ray=view.xz.div(view.xz.length().max(.0001));
    // A continuous angular interpolation of the measured eight horizon sectors.
    let scattered:Node=vec3(0),weights:Node=float(0);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4, weight=ray.dot(vec2(Math.cos(a),Math.sin(a))).max(0).pow(8);
      scattered=scattered.add(this.horizon[i].mul(weight));weights=weights.add(weight);
    }
    const distance=view.length().toVar();
    const downward=view.y.negate().div(distance.max(.0001)).clamp().toVar();
    const airlight=Fn(()=>{
      const result=vec3(0).toVar();
      If(downward.lessThan(.45),()=>{
        result.assign(scattered.div(weights.max(.0001)));
      });
      If(downward.greaterThan(.04),()=>{
        // The low-frequency directional field fits in an existing uniform
        // group even when the surface uses every sampled texture binding.
        const row=downward.mul(4).toVar();
        const first=uint(row.floor()).mul(3).toVar();
        const second=first.add(3).min(12).toVar();
        const ring=(offset:Node)=>this.downwardAirlight.element(offset)
          .add(this.downwardAirlight.element(offset.add(1)).mul(ray.x))
          .add(this.downwardAirlight.element(offset.add(2)).mul(ray.y));
        const overGround=mix(ring(first),ring(second),row.fract()).max(0);
        result.assign(mix(result,overGround,smoothstep(.04,.45,downward)));
      });
      return result;
    })();
    const transmission=exp(distance.mul(this.extinction).negate());
    this.fogNode=fog(airlight,transmission.oneMinus());
  }
  /** Same UNORM samples, clamped footprint and texel centres as the material sun. */
  sunRatioAt(x:number,y:number,z:number){
    const d=this.direction.value, lift=y/Math.max(.05,d.y);
    const u=Math.max(0,Math.min(32,(x-d.x*lift)/100+16));
    const v=Math.max(0,Math.min(32,(z-d.z*lift)/100+16));
    const x0=Math.floor(u),z0=Math.floor(v),x1=Math.min(32,x0+1),z1=Math.min(32,z0+1);
    const f=u-x0,g=v-z0,p=this.cloud.image.data as Uint8Array;
    return ((1-g)*((1-f)*p[z0*33+x0]+f*p[z0*33+x1])+g*((1-f)*p[z1*33+x0]+f*p[z1*33+x1]))/127.5;
  }
  update(weather:Weather,skyScale:number,tint:Vector3,sunDirection:Vector3,sunRGB:Vector3,density:number) {
    const data=transfer[weather];
    this.direction.value.copy(sunDirection);this.sunRGB.value.copy(sunRGB);
    this.skyIrradiance.fromArray(data.skyIrradiance).multiply(tint).multiplyScalar(skyScale);
    for(let i=0;i<8;i++)this.horizon[i].value.fromArray(data.horizon[i]).multiply(tint).multiplyScalar(skyScale);
    for(const [row,ring] of data.downwardAirlight.entries()){
      const mean=this.downwardCoefficients[row*3].set(0,0,0);
      const cosine=this.downwardCoefficients[row*3+1].set(0,0,0);
      const sine=this.downwardCoefficients[row*3+2].set(0,0,0);
      for(const [sector,rgb] of ring.entries()){
        const a=sector*Math.PI/4, radiance=new Vector3().fromArray(rgb).multiply(tint).multiplyScalar(skyScale);
        mean.addScaledVector(radiance,1/8);
        cosine.addScaledVector(radiance,Math.cos(a)/4);
        sine.addScaledVector(radiance,Math.sin(a)/4);
      }
    }
    const pixels=this.cloud.image.data as Uint8Array;
    data.cloudRatio.forEach((v,i)=>{pixels[i]=Math.round(Math.max(0,Math.min(2,v))*127.5);});
    this.cloud.needsUpdate=true;this.extinction.value=density;
  }
}
