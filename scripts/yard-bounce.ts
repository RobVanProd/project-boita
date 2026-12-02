import strip from '../assets/service-yard-paint.json';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PNG } from 'pngjs';
import yard from '../assets/service-yard.json';
import type { Triple } from '../src/atmosphere/irradiance-bake';

/** Area-average the actual dry yard BRDF's diffuse albedo before tracing bounce.
 * The source JPEG is sRGB and the packed aggregate measurement is linear.
 * One metre bins are smaller than the bake's 1.25 metre occupancy voxels. */
export async function loadYardBounce() {
  const mask=await readFile('public/assets/site-surfaces/service-yard-paint.png');
  if(createHash('sha256').update(mask).digest('hex')!==strip.maskSha256)throw Error('Service-yard paint differs from its registered area table');
  const image=await loadImage(await readFile(yard.albedo.path));
  const canvas=createCanvas(image.width,image.height),ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);const rgb=ctx.getImageData(0,0,image.width,image.height).data;
  const detail=PNG.sync.read(await readFile('public/assets/surface-response/asphalt_02_1k.png'));
  const [x0,z0,x1,z1]=yard.boundsXZ,scale=yard.pixelsPerMetre,w=x1-x0,h=z1-z0;
  const means=Array.from({length:w*h},():Triple=>[0,0,0]);
  const linear=Float64Array.from({length:256},(_,i)=>i<=10?i/255/12.92:((i/255+.055)/1.055)**2.4);
  const index=(x:number,z:number)=>Math.max(0,Math.min(h-1,Math.floor(z-z0)))*w+Math.max(0,Math.min(w-1,Math.floor(x-x0)));
  const wrap=(i:number,n:number)=>(i%n+n)%n;
  for(let j=0;j<image.height;j++)for(let i=0;i<image.width;i++){
    const x=x0+(i+.5)/scale,z=z1-(j+.5)/scale,k=(j*image.width+i)*4;
    const fi=wrap(Math.floor(x/3*detail.width),detail.width),fj=wrap(Math.floor(-z/3*detail.height),detail.height);
    const fine=detail.data[4*(fj*detail.width+fi)+3]/255;
    const aggregate=Math.max(-.30,Math.min(.5,2*fine-1.36));
    const sum=means[index(x,z)],binder=.78*(1+.67*aggregate)/(scale*scale);
    for(let c=0;c<3;c++)sum[c]+=linear[rgb[k+c]]*binder;
  }
  // Registered pigment coverage is area-integrated from the runtime mask
  // at its original resolution, including partially worn divider edges.
  const paint=strip.binderSRGB.match(/../g)!.map(hex=>linear[parseInt(hex,16)]);
  for(const [bin,coverage] of Object.entries(strip.areaPerSquareMetre)){
    const [x,z]=bin.split(',').map(Number),color=means[index(x,z)];
    for(let c=0;c<3;c++)color[c]=color[c]*(1-coverage)+paint[c]*coverage;
  }
  return (x:number,z:number):Triple=>means[index(x,z)];
}
