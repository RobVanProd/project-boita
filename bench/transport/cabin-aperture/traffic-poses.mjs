/** Attach the release's actual moving actors to the exported street by surface identity. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {Vector3} from 'three';
import {sha} from './hero.mjs';

export async function trafficPoses(out,donors,group,time){
  const spec=JSON.parse(await readFile(path.join(donors,'donors.json'),'utf8'));
  if(!spec.exact||spec.warnings.length||spec.time!==42||spec.provenance.sourceDirty)throw Error('Wrong donor export.');
  const archived=spec.objects.filter(o=>o.root===group.name),actors=[];
  group.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry.attributes.position||/shadow.caster|shadow.proxy|contact.occlusion|underbody.contact/i.test(o.name))return;
    const mats=Array.isArray(o.material)?o.material:[o.material];
    if(mats.every(m=>!m.visible||m.isMeshBasicMaterial))return;
    actors.push(o);
  });
  if(actors.length!==archived.length)throw Error('Vehicle surface count mismatch '+actors.length+'/'+archived.length);
  const folder=path.join(out,'traffic-'+time);
  await mkdir(folder,{recursive:true});
  const rows=[];
  let maxPositionError=0,maxWorldError=0,maxNormalError=0;
  const point=new Vector3(),normal=new Vector3(),posed=new Vector3();
  for(const [i,o] of actors.entries()){
    const donor=archived[i],g=spec.geometries[donor.geometry],p=o.geometry.attributes.position,n=o.geometry.attributes.normal;
    if(donor.name!==o.name)throw Error('Surface ordering differs at '+donor.id+': '+o.name+'/'+donor.name);
    const shapes=Array.isArray(o.material)?o.material:[o.material];
    // The production reflection setup wraps the front pane, retaining its original material name.
    if(shapes.length!==donor.materials.length||shapes.some((m,j)=>m.name!==spec.materials[donor.materials[j]].name))
      throw Error('Surface material identity differs at '+donor.id+' '+o.name);
    const row={donor:donor.id,name:o.name,world:o.matrixWorld.toArray(),skinned:Boolean(o.isSkinnedMesh),vertices:p.count};
    let coords;
    if(time===42||o.isSkinnedMesh){
      coords=new Float32Array(p.count*3);
      for(let j=0;j<p.count;j++)o.getVertexPosition(j,point).toArray(coords,3*j);
    }
    if(time===42){
      const saved=await readFile(path.join(donors,g.attrs.position.file));
      const vertices=new Float32Array(saved.buffer,saved.byteOffset,saved.byteLength/4);
      if(vertices.length!==coords.length)throw Error('Source vertex count differs at '+donor.id);
      let largest=0;
      for(let k=0;k<coords.length;k++)largest=Math.max(largest,Math.abs(coords[k]-vertices[k]));
      maxPositionError=Math.max(maxPositionError,largest);
      const matrixError=Math.max(...row.world.map((v,k)=>Math.abs(v-donor.world[k])));
      maxWorldError=Math.max(maxWorldError,matrixError);
      if(largest>2e-5||matrixError>2e-6)throw Error('Different posed geometry at '+donor.id+' '+o.name+' '+largest+' '+matrixError);
    }
    if(o.isSkinnedMesh){
      const normals=new Float32Array(n.count*3);
      for(let j=0;j<n.count;j++){
        point.fromBufferAttribute(p,j).add(normal.fromBufferAttribute(n,j));
        o.applyBoneTransform(j,point);
        o.getVertexPosition(j,posed);
        point.sub(posed).normalize().toArray(normals,j*3);
      }
      if(time===42){
        const saved=await readFile(path.join(donors,g.attrs.normal.file));
        const archivedNormals=new Float32Array(saved.buffer,saved.byteOffset,saved.byteLength/4);
        if(archivedNormals.length!==normals.length)throw Error('Different skinned normal count at '+donor.id);
        for(let k=0;k<normals.length;k++)maxNormalError=Math.max(maxNormalError,Math.abs(normals[k]-archivedNormals[k]));
        if(maxNormalError>1e-5)throw Error('Different skinned normals at '+donor.id+': '+maxNormalError);
      }
      for(const [label,values] of Object.entries({position:coords,normal:normals})){
        const file=donor.id+'-'+label+'.f32',bytes=Buffer.from(values.buffer);
        await writeFile(path.join(folder,file),bytes);row[label]={file,sha256:sha(bytes)};
      }
    }
    rows.push(row);
  }
  const report={source:spec.provenance.commit,time,objects:rows,
    originalPhaseComparison:time===42?{maxPositionError,maxWorldError,maxNormalError}:null};
  await writeFile(path.join(folder,'actors.json'),JSON.stringify(report)+'\n');
}
