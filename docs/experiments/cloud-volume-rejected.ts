import { Data3DTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType } from 'three';
import type { Node } from 'three/webgpu';
import { Fn, If, Loop, cameraPosition, exp, float, mix, smoothstep, texture3D, vec3 } from 'three/tsl';

let noiseTexture:Data3DTexture|undefined;
function cloudNoise(){
  if(noiseTexture)return noiseTexture;
  const size=128,data=new Uint8Array(size*size*size);
  const blend=(a:number,b:number,t:number)=>a+(b-a)*t;
  const smooth=(t:number)=>t*t*(3-2*t);
  const lattice=(x:number,y:number,z:number,period:number)=>{
    let h=Math.imul(x&(period-1),92837111)^Math.imul(y&(period-1),689287499)^Math.imul(z&(period-1),283923481)^20261201;
    h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
    return ((h^(h>>>16))>>>0)/4294967295;
  };
  const value=(x:number,y:number,z:number,period:number)=>{
    x*=period;y*=period;z*=period;
    const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fx=smooth(x-ix),fy=smooth(y-iy),fz=smooth(z-iz);
    const plane=(k:number)=>blend(blend(lattice(ix,iy,k,period),lattice(ix+1,iy,k,period),fx),blend(lattice(ix,iy+1,k,period),lattice(ix+1,iy+1,k,period),fx),fy);
    return blend(plane(iz),plane(iz+1),fz);
  };
  // A repeatable 2 MiB field keeps the ray shader bounded. Periodic lattice
  // wrapping makes trilinear samples agree across each volume boundary.
  for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size,w=(z+.5)/size;
    const n=value(u,v,w,8)*.50+value(u,v,w,16)*.29+value(u,v,w,32)*.15+value(u,v,w,64)*.06;
    data[x+size*(y+size*z)]=Math.round(n*255);
  }
  const tex=new Data3DTexture(data,size,size,size);tex.name='original-periodic-cloud-density';
  tex.format=RedFormat;tex.type=UnsignedByteType;tex.minFilter=LinearFilter;tex.magFilter=LinearFilter;
  tex.wrapS=tex.wrapT=tex.wrapR=RepeatWrapping;tex.generateMipmaps=false;tex.needsUpdate=true;
  noiseTexture=tex;return tex;
}

/** Small volumetric cloud slab for the compact scene. Coefficients and the
 * two-sample sunlight estimate are artistic approximations, not a full weather
 * or multiple-scattering model. The same graph is captured into the sky IBL. */
export function cloudRadiance(sky: Node, direction: Node, coverage: Node, clock: Node, sunDirection: Node, sunColor: Node, ambientColor: Node) {
  const volumeNoise=cloudNoise();
  const density = Fn(([point]: Node[]) => {
    const p=point.add(vec3(clock.mul(7.0),0,clock.mul(2.1))).mul(vec3(.00018,.00020,.00018));
    const noise=texture3D(volumeNoise,p,float(0)).r;
    const threshold=float(.69).sub(coverage.mul(.30));
    const shape=smoothstep(threshold,threshold.add(.13),noise);
    const profile=smoothstep(900,1060,point.y).mul(float(1).sub(smoothstep(1330,1540,point.y)));
    return shape.mul(profile);
  });
  return Fn(() => {
    const transmitted=float(1).toVar('cloudTransmittance');
    const scattered=vec3(0).toVar('cloudScattering');
    const positiveY=direction.y.max(.035);
    const entry=float(900).sub(cameraPosition.y).div(positiveY).max(0);
    const exit=float(1540).sub(cameraPosition.y).div(positiveY).max(0);
    const step=exit.sub(entry).div(16);
    const cosine=direction.dot(sunDirection).clamp(-1,1);
    // Normalized Henyey–Greenstein single-scattering phase, g=0.55.
    const phase=float(1-.55*.55).div(float(4*Math.PI).mul(float(1+.55*.55).sub(cosine.mul(1.1)).pow(1.5)));
    If(direction.y.greaterThan(.035),()=>{
      Loop(16,({i})=>{
        const distance=entry.add(float(i).add(.5).mul(step));
        const point=cameraPosition.add(direction.mul(distance));
        const localDensity=density(point);
        const alpha=float(1).sub(exp(localDensity.mul(step).mul(-.006)));
        const lightDensity=density(point.add(sunDirection.mul(180))).add(density(point.add(sunDirection.mul(430))));
        const lightTransmittance=exp(lightDensity.mul(-.006*230));
        const source=ambientColor.mul(.65).add(sunColor.mul(phase).mul(lightTransmittance));
        // Approximate aerial perspective prevents distant, undersampled cloud
        // layers from drawing dark stripes all the way to the horizon.
        const distantRadiance=mix(sky,source,exp(distance.mul(-1/9000)));
        scattered.addAssign(distantRadiance.mul(alpha).mul(transmitted));
        transmitted.mulAssign(float(1).sub(alpha));
      });
    });
    const volume=sky.mul(transmitted).add(scattered);
    return mix(sky,volume,smoothstep(.035,.095,direction.y));
  })();
}
