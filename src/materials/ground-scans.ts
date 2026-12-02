import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import { awaitTextures, materialResponse, materialTexture, trackTexturePreparation } from './textures';

/** One array binding per optical channel. Each repeatable scan retains its own mip chain. */
export const landScans=['grass_004','dry_mud_field_001','sandy_gravel_02','aerial_grass_rock','dry_decay_leaves','coast_sand_rocks_02','coral_ground_02','sparse_grass','brown_mud_leaves_01','forest_leaves_02'] as const;
export function landScanLayers(color:boolean) {
  const maps=landScans.map(name=>color?materialTexture(name==='sandy_gravel_02'?'sandy_gravel_02_balanced':name,'diff'):materialResponse(name));
  const layers=new DataArrayTexture(new Uint8Array(4*maps.length),1,1,maps.length);
  layers.name=color?'Coastal ground pigment layers':'Coastal ground response layers';
  if(color)layers.colorSpace=SRGBColorSpace;
  layers.wrapS=layers.wrapT=RepeatWrapping;layers.anisotropy=8;
  layers.generateMipmaps=true;layers.minFilter=LinearMipmapLinearFilter;layers.magFilter=LinearFilter;
  if(typeof window==='undefined')return layers;
  const load=awaitTextures().then(()=>{
    const size=1024, stride=4*size*size, data=new Uint8Array(stride*maps.length);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    // Standard HTML texture upload flips the PNG/JPEG vertically. The raw array upload does not.
    ctx.setTransform(1,0,0,-1,0,size);
    maps.forEach((tex,i)=>{
      const image=tex.image as HTMLImageElement;
      if(image?.width!==size || image.height!==size)throw Error('Missing ground scan '+landScans[i]);
      ctx.clearRect(0,0,size,size);ctx.drawImage(image,0,0);
      data.set(ctx.getImageData(0,0,size,size).data,i*stride);
    });
    layers.image={data,width:size,height:size,depth:maps.length};
    layers.needsUpdate=true;
  });
  trackTexturePreparation(load);
  return layers;
}
