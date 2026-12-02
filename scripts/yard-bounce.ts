import grain from '../assets/service-yard-binder.json';
import strip from '../assets/service-yard-paint.json';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PNG } from 'pngjs';
import yard from '../assets/service-yard.json';
import type { Triple } from '../src/atmosphere/irradiance-bake';


/** Exact area averages of the periodic fine binder scan over the yard map's
 * 50 mm texels. Fractional overlaps at source pixel edges preserve mean energy. */
function binderFootprints(detail: PNG, bins: number) {
  const tile = new Float64Array(bins * bins);
  const w = detail.width / bins, h = detail.height / bins;
  for (let y = 0; y < bins; y++) for (let x = 0; x < bins; x++) {
    const x0 = x*w, x1 = (x+1)*w, y0 = y*h, y1 = (y+1)*h;
    let sum = 0;
    for (let j = Math.floor(y0); j < Math.ceil(y1); j++) {
      const dy = Math.min(j+1,y1)-Math.max(j,y0);
      for (let i = Math.floor(x0); i < Math.ceil(x1); i++) {
        const dx = Math.min(i+1,x1)-Math.max(i,x0);
        const a = detail.data[(j*detail.width+i)*4+3];
        sum += dx*dy*(a-grain.alphaZero)*grain.linearGain/grain.alphaSteps;
      }
    }
    tile[y*bins+x] = sum/(w*h);
  }
  return tile;
}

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
  const mineral=PNG.sync.read(await readFile(yard.response.path));
  if (mineral.width!==image.width || mineral.height!==image.height) throw Error('Yard pigment and material coverage grids differ');
  const tileSize=grain.repeatMetres*scale, fineTile=binderFootprints(detail,tileSize);
  const means=Array.from({length:w*h},():Triple=>[0,0,0]);
  const linear=Float64Array.from({length:256},(_,i)=>i<=10?i/255/12.92:((i/255+.055)/1.055)**2.4);
  const index=(x:number,z:number)=>Math.max(0,Math.min(h-1,Math.floor(z-z0)))*w+Math.max(0,Math.min(w-1,Math.floor(x-x0)));
  const wrap=(i:number,n:number)=>(i%n+n)%n;
  for(let j=0;j<image.height;j++)for(let i=0;i<image.width;i++){
    const x=x0+(i+.5)/scale,z=z1-(j+.5)/scale,k=(j*image.width+i)*4;
    const col=wrap(x0*scale+i,tileSize),row=wrap(-z1*scale+j,tileSize);
    const loose=Math.max(0,Math.min(1,2*mineral.data[k+3]/255-1));
    const reflectance=(1-loose)*fineTile[row*tileSize+col]+loose;
    const sum=means[index(x,z)],binder=.78*grain.oldMean*reflectance/(scale*scale);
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
