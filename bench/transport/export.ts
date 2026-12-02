import { Color, Mesh, MeshStandardMaterial, Texture, type Group, type PerspectiveCamera } from 'three';
import skies from '../../assets/skies.json';
import skyTransport from '../../assets/sky-transport.json';
import { WEATHER, type Atmosphere } from '../../src/atmosphere/environment';
export type BakedSurface={width:number;height:number;surface:string;normal:string;topDown:boolean};
type Save=(name:string,bytes:ArrayBuffer|Blob)=>Promise<void>;
type Surface=MeshStandardMaterial & {ior?:number; clearcoat?:number;clearcoatRoughness?:number;specularIntensity?:number;transmission?:number;leafThicknessMetres?:number;leafKind?:string;colorNode?:unknown};
export async function exportFixture(group:Group,camera:PerspectiveCamera,atmosphere:Atmosphere,audit:unknown,save:Save,bakes=new Map<Surface,BakedSurface>()){
  const materials=new Map<Surface,number>(),textures=new Map<Texture,number>();
  const records:Record<string,unknown>[]=[],images:Record<string,unknown>[]=[],meshes:Record<string,unknown>[]=[];
  async function image(t?:Texture|null){
    if(!t)return null;
    const known=textures.get(t);if(known!==undefined)return known;
    const id=images.length;textures.set(t,id);
    const source=t.image as {width:number;height:number;data?:Uint8Array};
    if(!source?.width)throw Error('Unreadable fixture material texture '+t.name);
    const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
    const ctx=canvas.getContext('2d')!;
    if(source.data){const count=source.width*source.height;if(source.data.length!==4*count||source.data.BYTES_PER_ELEMENT!==1)throw Error('Expected byte RGBA texture '+t.name);ctx.putImageData(new ImageData(Uint8ClampedArray.from(source.data),source.width,source.height),0,0);}
    else ctx.drawImage(t.image as CanvasImageSource,0,0);
    const filename='texture-'+id+'.png',blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error(filename)),'image/png'));
    await save(filename,blob);t.updateMatrix();
    images.push({id,filename,name:t.name,colorSpace:t.colorSpace,flipY:t.flipY,matrix:t.matrix.toArray(),wrapS:t.wrapS,wrapT:t.wrapT,source:(t.image as HTMLImageElement).currentSrc||null});
    return id;
  }
  async function material(m:Surface){
    const known=materials.get(m);if(known!==undefined)return known;
    const id=records.length;materials.set(m,id);
    if(m.colorNode&&!bakes.has(m))throw Error('Cannot export an unbaked spatial material: '+m.name);
    const maps:Record<string,number|null>={};
    for(const key of ['map','roughnessMap','metalnessMap','normalMap','bumpMap','alphaMap','emissiveMap'] as const)maps[key]=await image(m[key]);
    records.push({id,name:m.name,type:m.type,color:m.color.toArray(),emissive:m.emissive?.toArray()??[0,0,0],emissiveIntensity:m.emissiveIntensity??0,roughness:m.roughness??1,metalness:m.metalness??0,normalScale:m.normalScale?.toArray()??[1,1],bumpScale:m.bumpScale??0,opacity:m.opacity,alphaTest:m.alphaTest,transparent:m.transparent,side:m.side,vertexColors:m.vertexColors,ior:m.ior??1.5,specularIntensity:m.specularIntensity??1,clearcoat:m.clearcoat??0,clearcoatRoughness:m.clearcoatRoughness??0,transmission:m.transmission??0,leafThickness:m.leafThicknessMetres??null,leafKind:m.leafKind??null,baked:bakes.get(m)??null,maps});
    return id;
  }
  const parts:ArrayBuffer[]=[],align=4;let offset=0;
  for(const mesh of group.children){
    if(!(mesh instanceof Mesh)||Array.isArray(mesh.material))throw Error('Fixture export requires one material per mesh.');
    const attrs:Record<string,unknown>={};
    for(const name of ['position','normal','uv','color','bend','tangent','bakeUV']){const a=mesh.geometry.getAttribute(name);if(!a)continue;
      const array=Float32Array.from(a.array);attrs[name]={offset,length:array.length,itemSize:a.itemSize};
      parts.push(array.buffer);offset+=array.length*align;}
    meshes.push({name:mesh.name,id:meshes.length+1,material:await material(mesh.material as Surface),attributes:attrs});
  }
  await save('geometry.bin',new Blob(parts));
  const weather=atmosphere.state.weather,preset=WEATHER[weather],sky=skies[weather];
  const calibrated=Reflect.has(atmosphere,'skyTransport');
  const sceneObject=Reflect.get(atmosphere,'scene');
  const skyTint=calibrated?[1,1,1]:weather==='sunset'?[1.13,.98,.80]:weather==='dusk'?[1.70,.70,.59]:weather==='night'?[.43,.63,1]:[1,1,1];
  const manifest={schema:1,audit,meshes,materials:records,textures:images,camera:{world:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray(),fov:camera.fov,aspect:camera.aspect,width:320,height:180},
    lighting:{weather,sky:{...sky,tint:skyTint,lower:new Color(calibrated?'#000000':'#4c5044').toArray(),radiance:atmosphere.skyRadiance.value,strength:sceneObject.environmentIntensity,rotation:sky.sunU-Math.atan2(preset.sun[2],preset.sun[0])/(2*Math.PI)},
      sun:{direction:atmosphere.state.sunDirection.toArray(),color:atmosphere.sun.color.toArray(),irradiance:atmosphere.sun.intensity,cloudRatio:calibrated?skyTransport[weather].cloudRatio:null},
      hemisphere:{sky:atmosphere.hemisphere.color.toArray(),ground:atmosphere.hemisphere.groundColor.toArray(),intensity:atmosphere.hemisphere.intensity},displayExposure:preset.exposure}};
  await save('scene.json',new Blob([JSON.stringify(manifest)]));return {meshes:meshes.length,geometryBytes:offset,textures:images.length};
}
