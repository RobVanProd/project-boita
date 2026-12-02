/** Rebuild the local static diffuse-transfer texture from the authored world.
 * Run with node --import tsx scripts/bake-irradiance.ts. CPU only. */
import {createCanvas,loadImage,ImageData} from '@napi-rs/canvas';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Color,DataTexture,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Texture,TextureLoader,Vector3,type Object3D} from 'three';
import skies from '../assets/skies.json';
import {WEATHER} from '../src/atmosphere/environment';
import {IrradianceVoxelGrid,type Triple} from '../src/atmosphere/irradiance-bake';
import {SKY_SUPPORT_WEIGHT,PROBE_COUNT,PROBE_ORIGIN,PROBE_SPACING,PROBE_WEATHER} from '../src/atmosphere/irradiance-format';
import {prepareTreeAsset} from '../src/vegetation/licensed-tree';
import {createVegetation} from '../src/vegetation';
import {createSettlement} from '../src/world/settlement';
import {layout} from '../src/world/layout';
import {footpathDistance} from '../src/world/footpath';
import {createHarbor} from '../src/world/harbor';
import {createCoastalHinterland} from '../src/world/backcountry';
import {loadYardBounce} from './yard-bounce';
import {readTextureMean,type TextureMean} from './irradiance-texture-mean';
import serviceYard from '../assets/service-yard.json';

const out=process.argv[2]??'public/assets/lighting';
Object.defineProperty(globalThis,'document',{value:{createElement:()=>createCanvas(8,8)},configurable:true});
Object.defineProperty(globalThis,'ImageData',{value:ImageData,configurable:true});
async function decoded(file:string,size:number) {
  const im=await loadImage(file),c=createCanvas(Math.min(size,im.width),Math.min(size,im.height)),ctx=c.getContext('2d');
  ctx.drawImage(im,0,0,c.width,c.height);return new DataTexture(new Uint8Array(ctx.getImageData(0,0,c.width,c.height).data),c.width,c.height);
}
const pbr=new Map<string,Texture>();
for(const name of await readdir('public/assets/pbr'))if(/_diff_.*\.jpg/.test(name)){
  pbr.set('/assets/pbr/'+name,await decoded('public/assets/pbr/'+name,96));
}
TextureLoader.prototype.load=function(url,onLoad){
  const tex=pbr.get(url)??new Texture();queueMicrotask(()=>onLoad?.(tex));return tex;
};
const dir='public/assets/vegetation/island_tree_02';
const tree=await prepareTreeAsset({basePath:dir+'/',gltf:await readFile(dir+'/island_tree_02_lod2.gltf','utf8'),
  async loadBuffer(s){return Uint8Array.from(await readFile(path.join(dir,s))).buffer;},
  async loadTexture(s){return decoded(path.join(dir,s),256);}});
if(tree.state!=='ready')throw Error(tree.error);
const texCache=new Map<Texture,TextureMean>();
function textureMean(map:Texture|null,cutoff:number):TextureMean {
  if(!map?.image)return {color:[1,1,1],alpha:1};
  const prior=texCache.get(map);if(prior)return prior;
  const sample=readTextureMean(map,cutoff);
  texCache.set(map,sample);return sample;
}
const meanPbr=(file:string)=>{
  const texture=pbr.get('/assets/pbr/'+file);
  if(!texture)throw Error('Missing diffuse scan '+file);
  return textureMean(texture,0).color;
};
const turf=meanPbr('grass_004_diff_1k.jpg'),soil=meanPbr('dry_mud_field_001_diff_1k.jpg');
const sandy=textureMean(pbr.get('/assets/pbr/sandy_gravel_02_balanced_diff_1k.jpg')!,0).color;
const road=meanPbr('asphalt_02_diff_1k.jpg');
const yardAt=await loadYardBounce(),walk=meanPbr('brushed_concrete_diff_1k.jpg');
// These shader materials bind the scans inside colorNode. Their material.color is
// the default white and their vertex channels carry wear masks rather than RGB.
const nodeAlbedo:Record<string,Triple>={
  'travel-worn-road-asphalt':road,'turnaround-road-asphalt':road,'road-aggregate-repairs':road,
  'cut-asphalt-edge':road,'walk-brushed-concrete':walk,
};
const sunRays:Triple[]=PROBE_WEATHER.map(w=>{
  const v=WEATHER[w].sun,az=Math.atan2(v[2],v[0]),el=skies[w].elevation;
  return [Math.cos(el)*Math.cos(az),Math.sin(el),Math.cos(el)*Math.sin(az)];
});
const grid=new IrradianceVoxelGrid(sunRays,(x,z)=>{
  const inland=layout.shoreX(z)-x,shoulder=Math.abs(x-layout.roadX(z)),mix=Math.min(1,Math.max(0,(inland-5)/15));
  const pathWorn=Math.max(0,1-footpathDistance(x,z)/1.05);
  const soilFraction=.36+pathWorn*.60;
  const color:Triple=shoulder<layout.roadHalfWidth?road:[0,1,2].map(c=>{
    const land=turf[c]*(1-soilFraction)+soil[c]*soilFraction;
    return sandy[c]*(1-mix)+land*mix;
  }) as Triple;
  return {height:layout.heightAt(x,z),color};
});
const matrix=new Matrix4(),inst=new Matrix4(),v=new Vector3();
function voxelize(root:Object3D){
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!(o instanceof Mesh)||Array.isArray(o.material))return;
    if(o.userData.grassCell||/photographic verge|rosettes|pennywort|headland-stands/i.test(o.name))return;
    const m=o.material as MeshStandardMaterial;
    if(!(m.color instanceof Color)||m.transparent&&m.opacity<.65||m.depthWrite===false)return;
    const tex=textureMean(m.map,m.alphaTest),color:Triple=nodeAlbedo[m.name]??[m.color.r*tex.color[0],m.color.g*tex.color[1],m.color.b*tex.color[2]];
    const yardSampler=m.name==='service-yard-aerial-asphalt'||m.name==='forecourt-corner-asphalt'?yardAt:undefined;
    const diffuse=1-(m.metalness??0);
    const g=o.geometry,pos=g.getAttribute('position'),vertex=m.vertexColors&&!nodeAlbedo[m.name]?g.getAttribute('color'):null,ix=g.index;
    g.computeBoundingSphere();const sphere=g.boundingSphere!;
    const count=o instanceof InstancedMesh?o.count:1;
    for(let i=0;i<count;i++){
      matrix.copy(o.matrixWorld);
      if(o instanceof InstancedMesh){o.getMatrixAt(i,inst);matrix.multiply(inst);}
      v.copy(sphere.center).applyMatrix4(matrix);const r=sphere.radius*matrix.getMaxScaleOnAxis();
      if(v.x+r< -162||v.x-r>75||v.z+r< -236||v.z-r>248)continue;
      const coordinates:Float32Array=new Float32Array(pos.count*3);
      for(let j=0;j<pos.count;j++){
        v.fromBufferAttribute(pos,j).applyMatrix4(matrix);coordinates[j*3]=v.x;coordinates[j*3+1]=v.y;coordinates[j*3+2]=v.z;
      }
      const xyz=(j:number):Triple=>[coordinates[j*3],coordinates[j*3+1],coordinates[j*3+2]];
      for(let k=0;k<(ix?.count??pos.count);k+=3){
        const i0=ix?ix.getX(k):k,i1=ix?ix.getX(k+1):k+1,i2=ix?ix.getX(k+2):k+2;
        const scaled:Triple=vertex?[
          color[0]*(vertex.getX(i0)+vertex.getX(i1)+vertex.getX(i2))/3,
          color[1]*(vertex.getY(i0)+vertex.getY(i1)+vertex.getY(i2))/3,
          color[2]*(vertex.getZ(i0)+vertex.getZ(i1)+vertex.getZ(i2))/3]:[...color];
        for(let c=0;c<3;c++)scaled[c]=Math.min(.98,Math.max(0,scaled[c]*diffuse));
        if(!Number.isFinite(scaled[0]+scaled[1]+scaled[2]))throw Error('Invalid RGB '+m.name+' '+JSON.stringify({color,tex,diffuse,i0,i1,i2}));
        grid.triangle(xyz(i0),xyz(i1),xyz(i2),scaled,tex.alpha,yardSampler);
      }
    }
  });
}
for(const root of [createSettlement(layout).group,createVegetation(layout).group,createCoastalHinterland(layout).group,createHarbor(layout)]){
  console.log('Voxelizing',root.name);voxelize(root);
}
console.log(grid.stats);
const bytes=grid.bake(z=>{if(z%10===0)console.log('Probe slice',z+1,'/',PROBE_COUNT[2]);});
const gz=gzipSync(bytes,{level:9});
await mkdir(out,{recursive:true});await writeFile(out+'/coastal-irradiance.bin.gz',gz);
await writeFile(out+'/provenance.json',JSON.stringify({version:2,skyVisibility:{model:"Cosine-weighted escape conditional on the PMREM horizon, using the same primary rays and signed-axis interpolation as the diffuse bounce.",horizonFade:[-.18,-.012],openAxes:SKY_SUPPORT_WEIGHT,legacy:"BIR1 full-domain visibility and bounce block retained verbatim."},domain:{origin:PROBE_ORIGIN,spacing:PROBE_SPACING,count:PROBE_COUNT},
  worldSeed:layout.seed,raysPerProbe:64,secondarySkyRays:12,voxelMetres:1.25,traceMetres:60,sunDirections:sunRays,
  yardReflectance:{albedo:serviceYard.albedo.sha256,response:serviceYard.response.sha256,areaAverageMetres:1},
  source:'Actual static service yard, marina, terrain height field, trees and shrubs with covered leaf area, authored RGB and photographic mean albedo. Moving objects are receivers. Grass below voxel scale is represented by its ground reflectance.',
  units:'Dimensionless first-diffuse-hit transfer; runtime sky E and direct normal E match the scene lighting.',stats:grid.stats,
  bytes:gz.length,uncompressedBytes:bytes.length,sha256:createHash('sha256').update(gz).digest('hex')},null,2)+'\n');
console.log('Baked',gz.length,'bytes',grid.stats);
