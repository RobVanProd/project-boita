/** Rebuild the local static diffuse-transfer texture from the authored world.
 * Run with node --import tsx scripts/bake-irradiance.ts. CPU only. */
import {createCanvas,loadImage,ImageData} from '@napi-rs/canvas';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Color,DataTexture,Group,InstancedMesh,LinearSRGBColorSpace,Matrix4,Mesh,MeshStandardMaterial,Texture,TextureLoader,Vector3,type Object3D} from 'three';
import skies from '../assets/skies.json';
import {WEATHER} from '../src/atmosphere/environment';
import {IrradianceVoxelGrid,type Triple} from '../src/atmosphere/irradiance-bake';
import {SKY_SUPPORT_WEIGHT,PROBE_COUNT,PROBE_ORIGIN,PROBE_SPACING,PROBE_WEATHER} from '../src/atmosphere/irradiance-format';
import {prepareTreeAsset} from '../src/vegetation/licensed-tree';
import {WATER_EXTINCTION_PER_METRE,DOWNWELLING_PATH_PER_DEPTH,DOWNWELLING_SURFACE_TRANSMITTANCE} from '../src/water/optics';
import {bankWeightAt,WOODLAND,WORKSHOP_FLOOR} from '../src/world/woodland-footprint';
import {createVegetation} from '../src/vegetation';
import {prepareVergeAsset} from '../src/vegetation/verge-scan';
import {buildCoastalTerrain} from '../src/world/terrain-grid';
import {makeBankBounce} from './bank-bounce';
import {stationCover} from '../src/world/station-groundcover';
import {vergeGrowth} from '../src/vegetation/grass';
import {createSettlement} from '../src/world/settlement';
import {layout} from '../src/world/layout';
import {smoothstep} from '../src/core/random';
import {footpathDistance} from '../src/world/footpath';
import {createHarbor} from '../src/world/harbor';
import {createTidalStones} from '../src/world/tidal-stones';
import {createCoastalHinterland} from '../src/world/backcountry';
import {loadYardBounce} from './yard-bounce';
import {readTextureMean,type TextureMean} from './irradiance-texture-mean';
import serviceYard from '../assets/service-yard.json';
import bankHeight from '../assets/bank-understorey-height.json';
import binderGrain from '../assets/service-yard-binder.json';
import surfaceResponses from '../assets/surface-response.json';
import stallPaint from '../assets/service-yard-paint.json';

const out=process.argv[2]??'public/assets/lighting';
Object.defineProperty(globalThis,'document',{value:{createElement:()=>createCanvas(8,8)},configurable:true});
Object.defineProperty(globalThis,'ImageData',{value:ImageData,configurable:true});
const images=new Map<string,{texture:Texture;listeners:((tex:Texture)=>void)[];ready:boolean}>();
const fileHashes=new Map<string,string>();
const sha=(data:NodeJS.ArrayBufferView|string)=>createHash('sha256').update(data).digest('hex');
async function decoded(file:string,limit=Infinity) {
  const data=await readFile(file), im=await loadImage(data);
  if(!(im.width>0 && im.height>0))throw Error('Empty bake image '+file);
  const c=createCanvas(Math.min(limit,im.width),Math.min(limit,im.height)),ctx=c.getContext('2d');
  ctx.drawImage(im,0,0,c.width,c.height);
  const t=new DataTexture(new Uint8Array(ctx.getImageData(0,0,c.width,c.height).data),c.width,c.height);
  t.userData.bakeSource=file.replaceAll('\\','/');
  fileHashes.set(t.userData.bakeSource,sha(data));
  return t;
}
function requestImage(url:string,onLoad?: (tex:Texture)=>void) {
  let image=images.get(url);
  if(!image){
    const texture=new Texture();
    texture.userData.bakeSource='public'+url;
    image={texture,listeners:[],ready:false};
    images.set(url,image);
  }
  if(onLoad){
    const texture=image.texture;
    if(image.ready)queueMicrotask(()=>onLoad(texture));
    else image.listeners.push(onLoad);
  }
  return image.texture;
}
TextureLoader.prototype.load=function(url,onLoad){return requestImage(url,onLoad);};
const dir='public/assets/vegetation/island_tree_02';
const tree=await prepareTreeAsset({basePath:dir+'/',gltf:await readFile(dir+'/island_tree_02_lod2.gltf','utf8'),
  async loadBuffer(s){return Uint8Array.from(await readFile(path.join(dir,s))).buffer;},
  async loadTexture(s){return decoded(path.join(dir,s),256);}});
if(tree.state!=='ready')throw Error(tree.error);
const vergeDir='public/assets/vegetation/grass_medium_02';
async function bankFile(file:string){
  const bytes=await readFile(file);
  fileHashes.set(file.replaceAll('\\','/'),sha(bytes));
  return bytes;
}
const displacement=await bankFile(bankHeight.source);
if(sha(displacement)!==bankHeight.sourceSha256)throw Error('Bank relief lookup differs from its source displacement scan');
const verge=await prepareVergeAsset({
  gltf:(await bankFile(path.join(vergeDir,'verge-tufts.gltf'))).toString('utf8'),
  async loadBuffer(name){return Uint8Array.from(await bankFile(path.join(vergeDir,name))).buffer;},
  async loadTexture(name){return decoded(path.join(vergeDir,name));}
});
if(verge.state!=='ready')throw Error('Cannot construct the planted bank for the diffuse bake: '+verge.error);
const graded=buildCoastalTerrain(layout),terrain=new Group();
for(const [index,geometry] of graded.entries()){
  const mesh=new Mesh(geometry);mesh.name='graded-terrain-and-seabed-tile-'+index;terrain.add(mesh);
}
const plants=createVegetation(layout,terrain);
const bankBounce=makeBankBounce(layout,graded,plants.group);
const roots=[createSettlement(layout).group,plants.group,createCoastalHinterland(layout).group,createHarbor(layout),createTidalStones(layout).group];
const terrainScans=['coral_ground_02_diff_1k.jpg','coast_sand_rocks_02_diff_1k.jpg','dry_decay_leaves_diff_1k.jpg','sparse_grass_diff_1k.jpg','brown_mud_leaves_01_diff_1k.jpg','forest_leaves_02_diff_1k.jpg','aerial_grass_rock_diff_1k.jpg','grass_004_diff_1k.jpg','dry_mud_field_001_diff_1k.jpg','sandy_gravel_02_balanced_diff_1k.jpg','asphalt_02_diff_1k.jpg','brushed_concrete_diff_1k.jpg'];
for(const scan of terrainScans)requestImage('/assets/pbr/'+scan);
// Small bright values in packed metalness maps can vanish when a JPEG is
// resized in gamma-encoded RGB. Average the original linear channel instead.
const metalInputs=new Set<Texture>();
for(const root of roots)root.traverse(object=>{
  if(!(object instanceof Mesh))return;
  for(const material of Array.isArray(object.material)?object.material:[object.material])
    if(material.metalness && material.metalnessMap)metalInputs.add(material.metalnessMap);
});
for(const [url,entry] of images){
  if(!url.startsWith('/assets/'))throw Error('Unresolved bake image '+url);
  // Preserve the cutout before thresholding. Opaque JPEGs only supply low-frequency albedo.
  const source=await decoded('public'+url,url.endsWith('.jpg')&&!metalInputs.has(entry.texture)?96:Infinity);
  entry.texture.image=source.image;entry.ready=true;
  for(const onLoad of entry.listeners.splice(0))onLoad(entry.texture);
}
const texCache=new Map<Texture,Map<number,TextureMean>>();
function textureMean(map:Texture|null,cutoff:number):TextureMean {
  if(!map)return {color:[1,1,1],alpha:1};
  let means=texCache.get(map);
  if(!means){means=new Map();texCache.set(map,means);}
  const prior=means.get(cutoff);if(prior)return prior;
  const sample=readTextureMean(map,cutoff,map.colorSpace===LinearSRGBColorSpace?'data':'srgb');
  means.set(cutoff,sample);return sample;
}
const meanPbr=(file:string)=>textureMean(images.get('/assets/pbr/'+file)!.texture,0).color;
const turf=meanPbr('grass_004_diff_1k.jpg'),soil=meanPbr('dry_mud_field_001_diff_1k.jpg');
const carbonate=meanPbr('coral_ground_02_diff_1k.jpg'),littoral=meanPbr('coast_sand_rocks_02_diff_1k.jpg');
const leaves=meanPbr('dry_decay_leaves_diff_1k.jpg'),bank=meanPbr('aerial_grass_rock_diff_1k.jpg');
const thatch=meanPbr('sparse_grass_diff_1k.jpg');
const understorey=meanPbr('brown_mud_leaves_01_diff_1k.jpg'),forest=meanPbr('forest_leaves_02_diff_1k.jpg');
const sandy=meanPbr('sandy_gravel_02_balanced_diff_1k.jpg');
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
  const bed=bankBounce.sample(x,z);
  const inland=layout.shoreX(z)-x,shoulder=Math.abs(x-layout.roadX(z)),mix=Math.min(1,Math.max(0,(inland-5)/15));
  const pathWorn=Math.max(0,1-footpathDistance(x,z)/1.05);
  const soilFraction=.36+pathWorn*.60;
  const litter=bankWeightAt(plants.deposits,x,z,0),sward=bankWeightAt(plants.deposits,x,z,1);
  const workshop=bankWeightAt(plants.deposits,x,z,2),establishedFloor=bankWeightAt(plants.deposits,x,z,3);
  // The voxel integrates the fine pigment masks. Use the same broad crown,
  // sand and traffic boundaries as the terrain, averaging the sub-voxel noise.
  const interior=smoothstep(7.15,9.8,x-layout.roadX(z))*smoothstep(6,12,inland)
    *smoothstep(.55,1.45,footpathDistance(x,z))*(1-stationCover(layout,x,z).extent);
  const established=smoothstep(.27,.73,vergeGrowth(x,z));
  const dry=smoothstep(.47,.61,sward*.51+(1-established)*.31),loose=smoothstep(.22,.78,.51);
  const color:Triple=shoulder<layout.roadHalfWidth?road:[0,1,2].map(c=>{
    const land=turf[c]*(1-soilFraction)+soil[c]*soilFraction;
    const exposed=land*(1-sward)+bank[c]*sward;
    const exposedScan=understorey[c]*(1-dry)+thatch[c]*dry;
    const surveyed=exposedScan*(1-bed.turf)+turf[c]*bed.turf;
    const openBank=exposed*(1-interior)+surveyed*interior;
    const floorSward=thatch[c]*(1-establishedFloor)+turf[c]*establishedFloor;
    const floor=understorey[c]*(1-establishedFloor)+floorSward*establishedFloor;
    const openGround=openBank*(1-workshop)+floor*workshop;
    const woodyLitter=leaves[c]*(1-loose)+forest[c]*loose;
    return sandy[c]*(1-mix)+(openGround*(1-litter)+woodyLitter*litter)*mix;
  }) as Triple;
  const height=layout.heightAt(x,z)+bed.heightDelta;
  if(height<0){
    // The probe volume resolves the broad substrate. Integrate the centred
    // mineral/rock masks over a voxel and the downward trip through the water.
    const depth=-height;
    const rise=Math.max(0,Math.min(1,(depth-.4)/1.9));
    const rocky=(.92-.82*.5)*rise*rise*(3-2*rise),loose=.39;
    for(let c=0;c<3;c++){
      const bed=(sandy[c]*(1-loose)+carbonate[c]*loose)*(1-rocky)+littoral[c]*rocky;
      color[c]=bed*DOWNWELLING_SURFACE_TRANSMITTANCE*Math.exp(-WATER_EXTINCTION_PER_METRE[c]*depth*DOWNWELLING_PATH_PER_DEPTH);
    }
  }
  return {height,color};
});
const rootedBank=bankBounce.finish();
const matrix=new Matrix4(),inst=new Matrix4(),v=new Vector3();
const metalBlue = new Map<Texture,number>();
const mappedMetals:Record<string,{source:string;blueMean:number;factor:number}> = {};
type SurfaceInput = {name:string;material:string;source:string|null;base:Triple;cutoff:number;mean:TextureMean;diffuse:number};
type InstancedSurfaceInput = SurfaceInput & {instances:number;triangles:number;geometrySha256:string};
const provenance={geometry:createHash('sha256'),materials:createHash('sha256'),stationOak:[] as InstancedSurfaceInput[],tidalStones:[] as InstancedSurfaceInput[],duneVines:[] as InstancedSurfaceInput[]};
let duneVinePigmentSha256: string | undefined;
function voxelize(root:Object3D){
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!(o instanceof Mesh)||Array.isArray(o.material))return;
    if(o.userData.grassCell||/photographic verge|rosettes|pennywort|headland-stands|^Rooted roadside turf$|^Station margin grass |^Bank grass runners |^Workshop understory /i.test(o.name))return;
    const m=o.material as MeshStandardMaterial;
    if(!(m.color instanceof Color)||m.transparent&&m.opacity<.65||m.depthWrite===false)return;
    const tex=textureMean(m.map,m.alphaTest),color:Triple=nodeAlbedo[m.name]??[m.color.r*tex.color[0],m.color.g*tex.color[1],m.color.b*tex.color[2]];
    const yardSampler=m.name==='service-yard-aerial-asphalt'||m.name==='forecourt-corner-asphalt'?yardAt:undefined;
    let metalness=m.metalness??0;
    if(metalness && m.metalnessMap) {
      const map=m.metalnessMap;
      if(!metalBlue.has(map))metalBlue.set(map,readTextureMean(map,0,'data').color[2]);
      const blueMean=metalBlue.get(map)!;
      mappedMetals[m.name]={source:map.userData.bakeSource,blueMean,factor:metalness};
      metalness*=blueMean;
    }
    const diffuse=1-metalness;
    const g=o.geometry,pos=g.getAttribute('position'),vertex=m.vertexColors&&!nodeAlbedo[m.name]?g.getAttribute('color'):null,ix=g.index;
    g.computeBoundingSphere();const sphere=g.boundingSphere!;
    const count=o instanceof InstancedMesh?o.count:1;
    const geometry=createHash('sha256');
    for(const attribute of [pos,ix,vertex,g.getAttribute('uv')])if(attribute){
      const a=attribute.array;
      geometry.update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
    }
    const info:SurfaceInput={name:o.name,material:m.name,source:m.map?.userData.bakeSource??null,base:color,cutoff:m.alphaTest,mean:tex,diffuse};
    let included=0;
    for(let i=0;i<count;i++){
      matrix.copy(o.matrixWorld);
      if(o instanceof InstancedMesh){o.getMatrixAt(i,inst);matrix.multiply(inst);}
      v.copy(sphere.center).applyMatrix4(matrix);const r=sphere.radius*matrix.getMaxScaleOnAxis();
      if(v.x+r< -162||v.x-r>75||v.z+r< -236||v.z-r>248)continue;
      geometry.update(new Uint8Array(Float64Array.from(matrix.elements).buffer));included++;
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
    if(included){
      const digest=geometry.digest('hex');
      provenance.geometry.update(digest);provenance.materials.update(JSON.stringify(info));
      if(o.userData.assetId==='biota-dune-vine') {
        if(!m.map?.image?.data)throw Error('Dune-vine pigment missing from the diffuse bake');
        duneVinePigmentSha256??=sha(m.map.image.data);
        provenance.duneVines.push({...info,instances:included,triangles:(ix?.count??pos.count)/3,geometrySha256:digest});
      }
      if(root.name==='tidal-stones'){
        provenance.tidalStones.push({...info,instances:included,triangles:(ix?.count??pos.count)/3,geometrySha256:digest});
      }
      if(g.userData.scaffoldTriangles||g.userData.stationSprigs){
        provenance.stationOak.push({...info,instances:included,triangles:(ix?.count??pos.count)/3,geometrySha256:digest});
      }
    }
  });
}
for(const root of roots){
  console.log('Voxelizing',root.name);voxelize(root);
}
const spray=provenance.stationOak.find(r=>r.source?.endsWith('/station-oak/sprigs.png'));
if(!spray||!(spray.mean.alpha>0 && spray.mean.alpha<1))throw Error('Released station oak is missing its measured spray cutout');
console.log('Station oak',provenance.stationOak);
console.log(grid.stats);
const bytes=grid.bake(z=>{if(z%10===0)console.log('Probe slice',z+1,'/',PROBE_COUNT[2]);});
const gz=gzipSync(bytes,{level:9});
await mkdir(out,{recursive:true});await writeFile(out+'/coastal-irradiance.bin.gz',gz);
await writeFile(out+'/provenance.json',JSON.stringify({version:2,skyVisibility:{model:"Cosine-weighted escape conditional on the PMREM horizon, using the same primary rays and signed-axis interpolation as the diffuse bounce.",horizonFade:[-.18,-.012],openAxes:SKY_SUPPORT_WEIGHT,legacy:"BIR1 layout for full-domain visibility and bounce, recalculated for the current static scene."},domain:{origin:PROBE_ORIGIN,spacing:PROBE_SPACING,count:PROBE_COUNT},
  inputs:{mappedMetals,rootedBank,seabed:{model:'Area-mean sand, carbonate and littoral sources with depth-conditioned coverage and return of downwelling illumination',meanMobileBed:.5,meanLooseFraction:.39},groundDeposits:{domain:WOODLAND,format:'RGBA8 row-major linear litter, open bank, workshop floor and sward establishment weights',sha256:sha(plants.deposits),interior:'Unmanaged road-to-dune bank outside the station verge and footpaths',workshop:{bounds:WORKSHOP_FLOOR,runners:plants.assets.find(a=>a.id==='workshop-understory')?.count??0,cover:'Sward, dormant blades and exposed soil in the established footprint outside the west, north and south fence lines'},sources:{soil:{id:'brown_mud_leaves_01',metres:1.30},litter:{id:'forest_leaves_02',metres:3.001},stubble:'sparse_grass',decay:'dry_decay_leaves'},integration:'Broad habitat masks are sampled per voxel. The scan albedos and sub-voxel height masks are area-averaged.'},geometrySha256:provenance.geometry.digest('hex'),materialSha256:provenance.materials.digest('hex'),fileSha256:Object.fromEntries([...fileHashes].sort()),stationOak:provenance.stationOak,tidalStones:provenance.tidalStones,duneVines:{pigmentRgbaSha256:duneVinePigmentSha256,patches:provenance.duneVines}},
  worldSeed:layout.seed,raysPerProbe:64,secondarySkyRays:12,voxelMetres:1.25,traceMetres:60,sunDirections:sunRays,
  yardReflectance:{albedo:serviceYard.albedo.sha256,response:serviceYard.response.sha256,binderGrain:{source:binderGrain.sourceSha256,packed:surfaceResponses.find(r=>r.asset==='asphalt_02')!.sha256,linearGain:binderGrain.linearGain,footprintMetres:1/serviceYard.pixelsPerMetre},paintCoverage:stallPaint.maskSha256,paintAreaM2:stallPaint.coveredAreaMetres2,areaAverageMetres:1},
  source:'Actual static service yard, marina, terrain height field, trees and shrubs with covered leaf area, authored RGB and photographic mean albedo. Moving objects are receivers. Grass below voxel scale is represented by its ground reflectance.',
  units:'Dimensionless first-diffuse-hit transfer; runtime sky E and direct normal E match the scene lighting.',stats:grid.stats,
  bytes:gz.length,uncompressedBytes:bytes.length,sha256:createHash('sha256').update(gz).digest('hex')},null,2)+'\n');
console.log('Baked',gz.length,'bytes',grid.stats);
