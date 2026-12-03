/** Serialize the ordinary, current hero only. Output is local measurement input. */
import path from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {Matrix4,Vector3} from 'three';
import {buildHero,sha} from './hero.mjs';

const [output,registration] = process.argv.slice(2);
const recipe=JSON.parse(await readFile(registration,'utf8'));
const {hero,fleet}=await buildHero(undefined,new Vector3());
const original=recipe.views.find(v=>v.id==='V5' && v.time===42);
fleet.update({time:42,weather:'noon'});fleet.group.updateMatrixWorld(true);
const head=hero.getObjectByName('Lee Perry-Smith photographic skin');
if(!head?.isMesh||head.material.normalScale.x!==.6||head.material.normalScale.y!==.6)throw Error('Changed skin material');
const max=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
if(max(head.matrixWorld.elements,original.head)>1e-7||max(hero.matrixWorld.elements,original.hero)>1e-7)
  throw Error('Original and integrated head transforms differ');
await mkdir(output,{recursive:true});
const categories={opaque:[],glass:[],eyewear:[]};
const sections={},skinned=[],p=new Vector3();
const inv=hero.matrixWorld.clone().invert();
const key='Lee Perry-Smith photographic skin';
hero.traverseVisible(o=>{
  if(!o.isMesh || !o.layers.isEnabled(0))return;
  if(o.isSkinnedMesh){o.skeleton.update();skinned.push({name:o.name,bones:o.skeleton.bones.length,vertices:o.geometry.attributes.position.count});}
  const materials=Array.isArray(o.material)?o.material:[o.material];
  const g=o.geometry,idx=g.index,position=g.attributes.position;
  const groups=materials.length===1?[{start:0,count:idx?.count??position.count,materialIndex:0}]:g.groups;
  const matrix=new Matrix4().multiplyMatrices(inv,o.matrixWorld);
  for(const group of groups) {
    const m=materials[group.materialIndex];
    if(!m.visible)continue;
    let c='opaque';
    if(m.name==='carconcept-Glass')c='glass';
    else if(m.name==='driver-tinted-lenses')c='eyewear';
    else if(m.transparent||m.opacity<.999)continue;
    if(m.alphaTest||m.alphaMap||group.count%3)throw Error('Unsupported opaque coverage '+m.name);
    const tris=new Float32Array(3*group.count);
    for(let j=0;j<group.count;j++){
      const i=idx?idx.getX(group.start+j):group.start+j;
      o.getVertexPosition(i,p).applyMatrix4(matrix).toArray(tris,3*j);
    }
    categories[c].push(Buffer.from(tris.buffer));
    sections[c+':'+m.name]=(sections[c+':'+m.name]??0)+group.count/3;
  }
});
if(!sections['eyewear:driver-tinted-lenses']||!sections['opaque:'+key]||!sections['glass:carconcept-Glass'])
  throw Error('An original subject layer is missing');
const files={};
for(const [c,parts] of Object.entries(categories)){
  const buf=Buffer.concat(parts);files[c]={file:c+'.f32',sha256:sha(buf),triangles:buf.length/36};
  await writeFile(path.join(output,c+'.f32'),buf);
}
const write=async(name,arr)=>{
 const buf=Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength);await writeFile(path.join(output,name),buf);
 return {file:name,sha256:sha(buf),values:arr.length};
};
const g=head.geometry;
const positions=g.getAttribute('position'),normal=g.getAttribute('normal'),uv=g.getAttribute('uv');
const skinToCar=inv.clone().multiply(head.matrixWorld);
const table=new Map(),pos=[],norm=[],tex=[],drawToSurface=new Uint32Array(positions.count);
for(let i=0;i<positions.count;i++){
 const xyz=[positions.getX(i),positions.getY(i),positions.getZ(i)];
 const n=[normal.getX(i),normal.getY(i),normal.getZ(i)];
 const uv2=[uv.getX(i),uv.getY(i)];
 const fingerprint=[...xyz,...n,...uv2].join(',');
 let id=table.get(fingerprint);
 if(id===undefined){id=pos.length/3;table.set(fingerprint,id);pos.push(...xyz);norm.push(...n);tex.push(...uv2);}
 drawToSurface[i]=id;
}
const indices=g.index?Uint32Array.from(g.index.array,i=>drawToSurface[i]):drawToSurface;
for(const [name,arr] of Object.entries({position:Float32Array.from(pos),normal:Float32Array.from(norm),
 uv:Float32Array.from(tex),index:indices,drawToSurface}))
  files[name]=await write(name+'.bin',arr);
const proof={time:42,crewneck:true,vertexSlots:positions.count,uniqueSurfaceVertices:pos.length/3,indexCount:indices.length,
  nativeIndexed:Boolean(g.index),skinToCar:skinToCar.toArray(),sections,files,
  head:head.matrixWorld.toArray(),hero:hero.matrixWorld.toArray(),normalMap:head.material.normalMap.name,
  skinned,gripSHA256:sha((await readFile('src/world/driver-grip-overhand.json','utf8')).replaceAll('\r\n','\n'))};
await writeFile(path.join(output,'shell.json'),JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify({counts:Object.fromEntries(['opaque','glass','eyewear'].map(k=>[k,files[k].triangles])),vertexSlots:positions.count,skinned:proof.skinned}));
