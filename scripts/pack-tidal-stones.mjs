/** Reduce the three CC0 shoreline scans while preserving their UV charts and photographed normals. */
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';

const sourceRoot=process.argv[2];
if (!sourceRoot) throw Error('Supply the directory containing the original Poly Haven glTF packages');
const destination='public/assets/pbr';
await mkdir(destination,{recursive:true});
await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures=true;
const scans=[];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const base64=data=>Buffer.from(data.buffer,data.byteOffset,data.byteLength).toString('base64');
const sources=JSON.parse(await readFile(new URL('../assets/tidal-stone-sources.json',import.meta.url),'utf8'));
for (const {id,files} of sources) {
  for (const [name,expected] of Object.entries(files)) {
    const input=await readFile(path.join(sourceRoot,id,name));
    if (input.byteLength !== expected.bytes || sha(input) !== expected.sha256) {
      throw Error('Shoreline scan does not match the pinned source file: '+id+'/'+name);
    }
  }
}
for (const {id} of sources) {
  const dir=path.join(sourceRoot,id),gltf=await readFile(path.join(dir,id+'.gltf'));
  const gltfData=JSON.parse(gltf),bin=await readFile(path.join(dir,id+'.bin'));
  const mesh=gltfData.meshes[0].primitives[0], sourceHashes={gltf:sha(gltf),geometry:sha(bin)};
  function attribute(index) {
    const a=gltfData.accessors[index],v=gltfData.bufferViews[a.bufferView];
    const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    const ArrayType={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
    if (!ArrayType||!components||v.byteStride) throw Error('Unsupported scan layout');
    return new ArrayType(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*components);
  }
  const position=attribute(mesh.attributes.POSITION),normal=attribute(mesh.attributes.NORMAL);
  const uv=attribute(mesh.attributes.TEXCOORD_0),indices=Uint32Array.from(attribute(mesh.indices));
  const color=mesh.attributes.COLOR_0===undefined?undefined:attribute(mesh.attributes.COLOR_0);
  const [simple,error]=MeshoptSimplifier.simplifyWithAttributes(indices,position,3,uv,2,[.2,.2],null,(id==='coast_rocks_05'?1200:600)*3,.015);
  const [remap,count]=MeshoptSimplifier.compactMesh(simple);
  const {min,max}=gltfData.accessors[mesh.attributes.POSITION];
  const radius=max.map((v,i)=>(v-min[i])/2),centre=max.map((v,i)=>(v+min[i])/2);
  const vertices=new Int16Array(count*3),normals=new Int16Array(count*3),uvs=new Uint16Array(count*2);
  const colors=color?new Uint8Array(count*3):null;
  for (let i=0;i<remap.length;i++) {
    const dest=remap[i];if(dest===0xffffffff)continue;
    const n=[2,1,0].map((axis,j)=>normal[i*3+axis]*radius[axis]*(j===2?-1:1));
    const length=Math.hypot(...n);
    for(const [j,axis] of [2,1,0].entries()) {
      vertices[3*dest+j]=Math.round((position[3*i+axis]-centre[axis])/radius[axis]*(j===2?-1:1)*32767);
      normals[3*dest+j]=Math.round(n[j]/length*32767);
      if(colors)colors[3*dest+j]=Math.round(255*color[4*i+j]);
    }
    for(const j of [0,1]) {
      const coord=uv[i*2+j];if(coord<-.00001||coord>1.00001)throw Error('UV wrapping requires explicit packing');
      uvs[dest*2+j]=Math.round(65535*Math.min(1,Math.max(0,coord)));
    }
  }
  for(const [inName,channel] of [['diff','diff'],['nor_gl','nor_gl'],['arm','rough']]) {
    const input=path.join(dir,'textures',id+'_'+inName+'_1k.jpg');
    sourceHashes[inName]=sha(await readFile(input));
    await copyFile(input,path.join(destination,id+'_'+channel+'_1k.jpg'));
  }
  scans.push({id,source:'https://polyhaven.com/a/'+id,license:'CC0-1.0',sourceHashes,
    sourceRadii:[radius[2],radius[1],radius[0]],sourceCentre:[centre[2],centre[1],-centre[0]],sourceTriangles:indices.length/3,triangles:simple.length/3,vertices:count,relativeError:error,
    position:base64(vertices),normal:base64(normals),uv:base64(uvs),index:base64(Uint16Array.from(simple)),color:colors?base64(colors):null});
  console.log(id,indices.length/3,'to',simple.length/3,'triangles',count,'vertices; relative error',error);
}
await writeFile('assets/tidal-stones.json',JSON.stringify(scans,null,2)+'\n');
