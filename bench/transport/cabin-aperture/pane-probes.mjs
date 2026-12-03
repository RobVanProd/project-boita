/** Outside the car, register an independent equal-solid-angle sky quadrature at the actual panes. */
import {writeFile} from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {Box3, Vector3} from 'three';
import {sha} from './hero.mjs';
import {solidStreet} from './street-blockers.mjs';

export async function writePaneProbes(out, hero, group, architecture, time) {
  const origins=[];
  const inverse=hero.matrixWorld.clone().invert();
  const point=new Vector3();
  for(const name of ['BodyWindshield','BodyDoorLWindow','BodyDoorRWindow','BodyRearwindow']) {
    const pane=hero.getObjectByName(name);
    if(!pane?.isMesh || pane.material.name!=='carconcept-Glass')throw Error('Original pane missing: '+name);
    const box=new Box3();
    const local=inverse.clone().multiply(pane.matrixWorld);
    for(let v=0;v<pane.geometry.attributes.position.count;v++) {
      pane.getVertexPosition(v,point).applyMatrix4(local);
      box.expandByPoint(point);
    }
    const center=box.getCenter(new Vector3());
    origins.push({name,local:center.toArray(),world:center.clone().applyMatrix4(hero.matrixWorld).toArray()});
  }
  const fleet=solidStreet(group.children.filter(o=>o.userData.cityVehicleId).map(o=>['fleet',o]));
  const azimuths=128,elevations=64;
  const directions=new Float32Array(azimuths*elevations*3),d=new Vector3(),world=new Vector3();
  // sin(elevation) is uniform on a hemisphere. Fixed sub-cell phase offsets avoid
  // sampling the same rows and columns of every canopy texture.
  const cells=azimuths*elevations;
  const flags=Buffer.alloc(origins.length*cells);
  for(let y=0;y<elevations;y++)for(let x=0;x<azimuths;x++) {
    const i=y*azimuths+x;
    const h=(y+((x*.618033988749895+.387)%1))/elevations;
    const phi=2*Math.PI*(x+((y*.754877666246693+.147)%1))/azimuths;
    const radius=Math.sqrt(1-h*h);
    d.set(radius*Math.cos(phi),h,radius*Math.sin(phi)).transformDirection(hero.matrixWorld);
    d.toArray(directions,3*i);
    for(const [k,p] of origins.entries()) {
      world.fromArray(p.world);
      if(architecture.hit(world,d)||fleet.hit(world,d))flags[k*cells+i]=1;
    }
  }
  const bytes=Buffer.from(directions.buffer);
  const prefix='external-'+time;
  await writeFile(path.join(out,prefix+'-dir.f32.gz'),gzipSync(bytes));
  await writeFile(path.join(out,prefix+'-rigid.u8.gz'),gzipSync(flags));
  await writeFile(path.join(out,prefix+'.json'),JSON.stringify({
    time,azimuths,elevations,origins,hero:hero.matrixWorld.toArray(),
    directionsSHA256:sha(bytes),rigidSHA256:sha(flags),
    settlementInstances:architecture.meshInstances,fleetInstances:fleet.meshInstances,
  },null,2)+'\n');
}
