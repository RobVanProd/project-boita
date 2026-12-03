/** Directional diffuse transport leaving the exact posed car, before any external scene is attached. */
import { Vector3 } from 'three';

export function cosine(n,u,v) {
  const tangent=new Vector3().crossVectors(Math.abs(n.y)<.95?new Vector3(0,1,0):new Vector3(1,0,0),n).normalize();
  const r=Math.sqrt(u), t=2*Math.PI*v;
  return tangent.clone().multiplyScalar(r*Math.cos(t))
    .addScaledVector(new Vector3().crossVectors(n,tangent),r*Math.sin(t))
    .addScaledVector(n,Math.sqrt(1-u)).normalize();
}

export function sheetReflection(c) {
  const t=Math.sqrt(1-(1-c*c)/2.25);
  const s=((c-1.5*t)/(c+1.5*t))**2,p=((t-1.5*c)/(t+1.5*c))**2;
  return s/(1+s)+p/(1+p);
}

export function sampleWindowExits(shell,glass,witnesses,count) {
  // originXYZ, directionXYZ, path throughput RGB, receiver row, diffuse events, glass events.
  const data=new Float32Array(witnesses.length*count*12);
  const summary=[];
  let offset=0;
  for(const [index,w] of witnesses.entries()) {
    const normal=new Vector3().fromArray(w.traceNormal);
    let direct=0,bounced=0,truncated=0;
    const truncatedWeightRGB=[0,0,0], escapedWeightRGB=[0,0,0];
    for(let i=0;i<count;i++){
      let seed=(11839+Math.imul(index+1,2246822519)+Math.imul(i+1,2654435761))>>>0;
      const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
      const u=(i+rand())/count,v=(i*.618033988749895+.312+index*.131)%1;
      const direction=cosine(normal,u,v);
      const origin=new Vector3().fromArray(w.world).addScaledVector(new Vector3().fromArray(w.geometricNormal),.00035);
      const weight=[1,1,1];
      let depth=0,boundaries=0;
      for(;;){
        const h=shell.hit(origin,direction),g=glass.hit(origin,direction);
        if(g&&g.distance<(h?.distance??Infinity)){
          if(++boundaries>64)throw Error('Trapped glass path');
          if(rand()<sheetReflection(Math.min(1,Math.abs(g.face.normal.dot(direction)))))
            direction.reflect(g.face.normal).normalize();
          origin.copy(g.point).addScaledVector(direction,.00035);continue;
        }
        if(!h){
          data.set([...origin.toArray(),...direction.toArray(),...weight,index,depth,boundaries],offset);
          offset+=12;
          weight.forEach((value,k)=>escapedWeightRGB[k]+=value);
          if(depth===0)direct++;else bounced++;
          break;
        }
        if(depth===5){
          truncated++;
          weight.forEach((value,k)=>truncatedWeightRGB[k]+=value);
          break;
        }
        depth++;
        const mat=shell.surface(h);
        for(let k=0;k<3;k++)weight[k]*=mat.albedo[k];
        const normal=h.face.normal.clone();if(normal.dot(direction)>0)normal.negate();
        origin.copy(h.point).addScaledVector(normal,.00035);
        direction.copy(cosine(normal,rand(),rand()));
      }
    }
    summary.push({index,launched:count,direct,bounced,truncated,truncatedWeightRGB,escapedWeightRGB});
  }
  return {data:Buffer.from(data.buffer,0,offset*4),summary};
}
