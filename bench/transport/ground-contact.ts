/** Compare the actual instanced root transforms against independent vertical
 * ray intersections with the released graded terrain. Units in the receipt are mm. */
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {DataTexture,DoubleSide,Group,InstancedMesh,Mesh,Ray,Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {MeshBVH} from 'three-mesh-bvh';

const [source,output]=process.argv.slice(2);
if(!source || !output)throw Error('Supply a release worktree and output JSON path.');
const root=resolve(source);
const moduleAt=(file:string)=>import(pathToFileURL(join(root,file)).href);
const {createVegetation}=await moduleAt('src/vegetation/index.ts');
const {prepareVergeAsset}=await moduleAt('src/vegetation/verge-scan.ts');
const {buildTerrainTiles}=await moduleAt('src/world/terrain-grid.ts');
const {layout}=await moduleAt('src/world/layout.ts');
const dir=join(root,'public/assets/vegetation/grass_medium_02');
const ready=await prepareVergeAsset({
  gltf:await readFile(join(dir,'verge-tufts.gltf'),'utf8'),
  loadBuffer:async(uri:string)=>Uint8Array.from(await readFile(join(dir,uri))).buffer,
  loadTexture:async(uri:string)=>{
    const image=await loadImage(await readFile(join(dir,uri)));
    const ctx=createCanvas(image.width,image.height).getContext('2d');
    ctx.drawImage(image,0,0);
    return new DataTexture(new Uint8Array(ctx.getImageData(0,0,image.width,image.height).data),image.width,image.height);
  }
});
if(ready.state!=='ready')throw Error(ready.error);
const terrain=new Group();
const tiles=buildTerrainTiles(layout,520,660,400,400,-8,0);
for(const [i,g] of tiles.entries()){
  const m=new Mesh(g);m.name='graded-terrain-and-seabed-tile-'+i;terrain.add(m);
}
const vegetation=createVegetation(layout,terrain);
const ground=new MeshBVH(mergeGeometries(tiles,false));
const ray=new Ray(new Vector3(),new Vector3(0,-1,0));
const regions=new Map<string,number[]>();
function record(key:string,delta:number){
  if(!regions.has(key))regions.set(key,[]);
  regions.get(key)!.push(delta);
}
for(const part of vegetation.group.children as InstancedMesh[]){
  if(!part.isInstancedMesh)continue;
  const group=/^(Meadow grass|Dune grass|Photographic verge|Coastal rosettes|Pennywort|Bank grass runners|Bent meadow grass|Low turf on bank)/.exec(part.name)?.[1];
  if(!group)continue;
  for(let i=0;i<part.count;i++){
    const m=part.instanceMatrix.array;
    const x=m[i*16+12],y=m[i*16+13],z=m[i*16+14];
    ray.origin.set(x,40,z);
    const hit=ground.raycastFirst(ray,DoubleSide);
    if(!hit)throw Error('Missing rendered support at '+[x,z]);
    const mm=1000*(y-hit.point.y);
    record(group,mm);record('all',mm);
    if(x>-28&&x< -5&&z> -36&&z<0)record('standingBank',mm);
  }
}
if(!['all','standingBank','Photographic verge','Pennywort','Bank grass runners'].every(g=>regions.has(g)))throw Error('Missing registered plant class');
const statistics=Object.fromEntries([...regions].map(([name,ds])=>{
  ds.sort((a,b)=>a-b);
  return [name,{count:ds.length,min:ds[0],median:ds[Math.floor(ds.length/2)],max:ds.at(-1),
    above10mm:ds.filter(d=>d>10).length,belowMinus10mm:ds.filter(d=>d< -10).length}];
}));
await writeFile(output,JSON.stringify({units:'mm above vertical triangle intersection',seed:layout.seed,
  standingBank:'-28 < x < -5; -36 < z < 0 metres',statistics},null,2)+'\n');
console.log(statistics);
