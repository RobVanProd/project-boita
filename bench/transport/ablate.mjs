import {spawn} from 'node:child_process';
import {access} from 'node:fs/promises';
import path from 'node:path';

const [root,final,output,...treatments]=process.argv.slice(2);
if(!output)throw Error('Usage: node bench/transport/ablate.mjs QA_ROOT FROZEN_FINAL_DIR RESULTS');
const packedSurfaces=path.join(root,'archived-surfaces-packed');
const oldSurfaces=await access(path.join(packedSurfaces,'index.html')).then(()=>packedSurfaces,()=>path.join(root,'archived-surfaces'));
const rows=[
  ['all',final,''],['old-surfaces',oldSurfaces,''],
  ['old-foliage',path.join(root,'archived-foliage'),''],['no-field',final,'probe=off'],
  ['old-screen-gi',final,'screenGI=legacy'],['old-reflections',final,'reflections=legacy'],
  ['old-atmosphere',final,'atmosphere=legacy'],['old-specular-filter',final,'specularAA=legacy'],
  ['unconditional-sky',final,'skyVisibility=legacy'],['no-traffic-reflections',final,'roadReflections=off'],
  ['original-wall-shadow',final,'wallShadow=legacy']
];
for(const treatment of treatments)if(!rows.some(([key])=>key===treatment))throw Error('Unknown treatment '+treatment);
const failed=[];
for(const [key,build,query] of rows){
  if(treatments.length&&!treatments.includes(key))continue;
  const destination=path.join(output,key);
  const pending=[];
  for(const weather of ['noon','sunset','overcast','wet']){
    if(!await access(path.join(destination,'sweep-'+weather+'.json')).then(()=>true,()=>false))pending.push(weather);
  }
  if(!pending.length)continue;
  const task=spawn(process.execPath,['bench/transport/world-review.mjs',build,destination,'sweep',pending.join(','),query],
    {stdio:'inherit',env:{...process.env,BIOTA_REVIEW_WIDTH:'640',BIOTA_REVIEW_HEIGHT:'360',BIOTA_REVIEW_VIEWS:'V2'}});
  const code=await new Promise((resolve,reject)=>{task.on('error',reject);task.on('close',resolve);});
  if(code!==0)failed.push(key+' (exit '+code+')');
}
if(failed.length)throw Error('Incomplete treatments: '+failed.join(', '));
