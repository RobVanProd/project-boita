import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {Vector3} from 'three';
import {solidStreet} from './street-blockers.mjs';

export async function spatialRigid(root, fleet, architecture, time) {
  const dir=path.join(root,String(time));
  const cfg=JSON.parse(await readFile(path.join(dir,'plan.json'),'utf8'));
  const traffic=solidStreet(fleet.group.children.filter(o=>o.userData.cityVehicleId).map(o=>['fleet',o]));
  const buffer=async file=>new Uint8Array(await readFile(path.join(dir,file))).buffer;
  const anchors=new Float32Array(await buffer('anchors.f32'));
  const ds=new Float32Array(await buffer('directions.f32'));
  const os=new Float32Array(await buffer('origins.f32'));
  const probe=new Float32Array(await buffer('quadrature.f32'));
  const ids=new Uint16Array(await buffer('sections.u16')),angular=new Uint16Array(await buffer('angular.u16'));
  const positions=Array.from({length:cfg.anchorCount},(_,k)=>new Vector3().fromArray(anchors,3*k));
  const direct=Array.from({length:cfg.rayCount},(_,k)=>new Vector3().fromArray(ds,3*k));
  const origins=Array.from({length:cfg.rayCount},(_,k)=>new Vector3().fromArray(os,3*k));
  const quadrature=Array.from({length:cfg.directionsPerAnchor},(_,k)=>new Vector3().fromArray(probe,3*k));
  const intersect=(o,d)=>architecture.hit(o,d)!==null||traffic.hit(o,d)!==null;
  const exterior=Buffer.alloc(cfg.anchorCount*quadrature.length);
  for(let a=0;a<positions.length;a++)for(let i=0;i<quadrature.length;i++)
    exterior[a*quadrature.length+i]=Number(intersect(positions[a],quadrature[i]));
  const displaced=Buffer.alloc(ids.length);
  for(let i=0;i<ids.length;i++)displaced[i]=Number(intersect(positions[ids[i]],direct[i%direct.length]));
  const originalAngular=Buffer.alloc(angular.length);
  for(let i=0;i<angular.length;i++)originalAngular[i]=Number(intersect(origins[i%origins.length],quadrature[angular[i]]));
  for(const [name,data] of Object.entries({exterior,displaced,originalAngular}))
    await writeFile(path.join(dir,'rigid-'+name+'.u8'),data);
  console.log('Registered rigid spatial controls',time,exterior.length,displaced.length,originalAngular.length);
}
