import { DataTexture, Float32BufferAttribute, LinearFilter, RGBFormat, UnsignedInt5999Type, type InstancedMesh } from 'three';
import type { MeshStandardNodeMaterial, Node, NodeBuilder } from 'three/webgpu';
import type PhysicalLightingModel from 'three/src/nodes/functions/PhysicalLightingModel.js';
import { attribute, BRDF_GGX, cameraViewMatrix, diffuseColor, mix, normalWorld, roughness, specularColor, specularF90, texture, uniform, vec3 } from 'three/tsl';
import { setScreenDiffuseReplacement } from '../../src/renderer/transport-channels';
import type { Atmosphere } from '../../src/atmosphere/environment';

/** Registered readback control. Incident fields describe the exact time, weather and donor geometry in the manifest. */
export async function oakAtlasControl(wood:InstancedMesh, material:MeshStandardNodeMaterial, atmosphere:Atmosphere, expectedGeometry:string, street=false) {
  const base=(street?'/street-atlas/':'/atlas-transfer/')+(atmosphere.state.weather==='overcast'?'overcast':'back')+'/';
  const manifestResponse=await fetch(base+'manifest.json');
  if(!manifestResponse.ok)throw Error('No packed oak receiver');
  const meta=await manifestResponse.json();
  if(Boolean(meta.worldDonors)!==street)throw Error('Street and isolated receiver inputs are not interchangeable');
  if(street){
    const source=meta.worldDonors.provenance;
    const fieldResponse=await fetch('/assets/lighting/coastal-irradiance.bin.gz');
    const field=await fieldResponse.arrayBuffer(), sig=new Uint8Array(field,0,2);
    const payload=sig[0]===31 && sig[1]===139
      ? await new Response(new Blob([field]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : field;
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',payload)),b=>b.toString(16).padStart(2,'0')).join('');
    if(!fieldResponse.ok || source.fieldSHA256!==actual || source.commit!==window.__BIOTA__.getDiagnostics().commit)
      throw Error('Street illumination comes from a different release or field');
  }
  if(meta.geometrySHA256!==expectedGeometry || meta.weather!==atmosphere.state.weather)
    throw Error('Atlas receiver uses a different wind geometry or weather');
  async function decode(name:string, expected:string) {
    const response=await fetch(base+name);
    if(!response.ok)throw Error('Missing receiver input '+name);
    const bytes=await response.arrayBuffer(), signature=new Uint8Array(bytes,0,2);
    // Local servers may expose gzip as the HTTP content encoding, in which
    // case Fetch has already transparently returned the decompressed bytes.
    const raw=signature[0]===31 && signature[1]===139
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : bytes;
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==expected)throw Error('Receiver bytes differ for '+name);
    return raw;
  }
  const uv=new Float32Array(await decode('uv.f32.gz',meta.uvSHA256));
  const geometry=wood.geometry.toNonIndexed();
  if(uv.length!==geometry.getAttribute('position').count*2)throw Error('Incorrect number of UV corners');
  geometry.setAttribute('oakTransferUV',new Float32BufferAttribute(uv,2));
  wood.geometry=geometry;
  const coords=attribute('oakTransferUV','vec2');
  const nodes=await Promise.all(['sky','bounce','solar'].map(async key=>{
    const pixels=new Uint32Array(await decode(key+'.rgb9e5.gz',meta.channels[key].rawSHA256));
    if(pixels.length!==meta.size*meta.size)throw Error('Incorrect lightmap dimensions');
    const tex=new DataTexture(pixels,meta.size,meta.size,RGBFormat,UnsignedInt5999Type);
    tex.minFilter=tex.magFilter=LinearFilter;tex.generateMipmaps=false;tex.needsUpdate=true;
    return texture(tex,coords).rgb;
  }));
  const [sky,bounceMap,solar]=nodes,weight=uniform(0),bounce=uniform(1);
  // Independently retain the ordinary animated cascaded solar term while
  // testing the camera-independent sky and bounce receiver.
  const solarTransfer=uniform(1);
  const screenReplacement=uniform(1);
  setScreenDiffuseReplacement(material,screenReplacement);
  const sun=uniform(atmosphere.state.sunDirection.clone().normalize());
  const previous=material.setupLightingModel;
  material.setupLightingModel=function() {
    const model=previous.call(this) as PhysicalLightingModel, prior=model.indirect;
    model.indirect=function(builder:NodeBuilder) {
      prior.call(this,builder);
      const ctx=builder.getContext() as {reflectedLight:{directDiffuse:Node;directSpecular:Node;indirectDiffuse:Node;indirectSpecular:Node}};
      const r=ctx.reflectedLight, incident=sky.add(bounceMap.mul(bounce));
      const single=vec3(0).toVar(), multiple=vec3(0).toVar();
      model.computeMultiscattering(single,multiple,specularF90);
      const incoming=atmosphere.skyTransport.sunNode.mul(normalWorld.dot(sun).max(0));
      const brdf=BRDF_GGX({lightDirection:cameraViewMatrix.transformDirection(sun),f0:specularColor,f90:specularF90,roughness});
      r.directDiffuse.assign(mix(r.directDiffuse,solar.mul(diffuseColor.rgb),weight.mul(solarTransfer)));
      r.directSpecular.assign(mix(r.directSpecular,solar.mul(Math.PI).min(incoming).mul(brdf),weight.mul(solarTransfer)));
      r.indirectDiffuse.assign(mix(r.indirectDiffuse,incident.mul(diffuseColor.rgb),weight));
      r.indirectSpecular.assign(mix(r.indirectSpecular,incident.mul(single.add(multiple)),weight));
    };
    return model;
  };
  material.needsUpdate=true;
  return {weight,bounce,solarTransfer,screenReplacement,manifest:meta};
}
