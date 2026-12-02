import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import { yardEdgeTexture } from '../materials/textures';
import { seededRandom } from '../core/random';
import type { WorldLayout } from '../core/types';
import { FORECOURT_CORNER_RADIUS, FORECOURT_MAX_Z, FORECOURT_MIN_Z } from './pavement';

export function addForecourtWear(group:Group,layout:WorldLayout,gravel:MeshStandardMaterial){
  const rng=seededRandom(layout.seed+342);
  const p:number[]=[],uv:number[]=[],c:number[]=[],indices:number[]=[];
  function transition(x0:number,z0:number,x1:number,z1:number,nx:number,nz:number){
    const seg=Math.ceil(Math.hypot(x1-x0,z1-z0)/.36),start=p.length/3;
    for(let k=0;k<=seg;k++){
      const t=k/seg,x=x0+(x1-x0)*t,z=z0+(z1-z0)*t;
      const lobes=.5+.25*Math.sin(x*1.75+z*.43)+.25*Math.sin(x*.48+z*1.03);
      const wornCorner=Math.exp(-((x+68)**2+(z-8)**2)/46)+Math.exp(-((x+68)**2+(z+53)**2)/32);
      // The ribbon crosses the broken pavement lip and the descending grade.
      // Loose stone gathers in short fans; intact sections expose their asphalt edge.
      const weather=.5+.28*Math.sin(x*.44+z*.29)+.22*Math.sin(x*.78-z*.127+1.3);
      const failure=Math.max(0,(weather-.37)/.63);
      const inside=.14+.36*lobes+1.52*failure**2+.80*wornCorner+.10*rng();
      const outside=.24+.57*lobes+.63*failure+.14*rng();
      for(const [offset,alpha] of [[-inside,0],[-inside*.43,.66],[.03,.95],[outside*.49,.47],[outside,0]]){
        const px=x+offset*nx,pz=z+offset*nz;
        const grade=layout.heightAt(px,pz)+.007;
        const y=offset<=0?2.695:Math.max(grade,2.695-Math.min(1,offset/.40)*.08);
        p.push(px,y,pz);uv.push(px/2,pz/2);c.push(1,1,1,alpha*(.21+.62*failure));
      }
      if(k===seg)continue;
      for(let j=0;j<4;j++){
        const a=start+k*5+j,b=a+5;
        if((x1-x0)*nz-(z1-z0)*nx>0)indices.push(a,a+1,b,b,a+1,b+1);
        else indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
  }
  for(const z of [FORECOURT_MIN_Z,FORECOURT_MAX_Z]){
    transition(-71,z,layout.roadX(z)-4.19-FORECOURT_CORNER_RADIUS,z,0,z===FORECOURT_MIN_Z?-1:1);
  }
  transition(-71,FORECOURT_MIN_Z,-71,FORECOURT_MAX_Z,-1,0);
  const edge=new BufferGeometry();
  edge.setAttribute('position',new Float32BufferAttribute(p,3));edge.setAttribute('uv',new Float32BufferAttribute(uv,2));
  edge.setAttribute('color',new Float32BufferAttribute(c,4));edge.setIndex(indices);edge.computeVertexNormals();
  const aggregate=gravel.clone();aggregate.name='weathered-lot-gravel';aggregate.side=DoubleSide;
  aggregate.color.setRGB(1,1,1);
  aggregate.map=yardEdgeTexture('diff');
  aggregate.normalMap=yardEdgeTexture('nor_gl');
  aggregate.roughnessMap=yardEdgeTexture('rough');
  const shoulder=new Mesh(edge,aggregate);shoulder.receiveShadow=true;group.add(shoulder);

  // Oil, turning scuffs and repairs are part of the registered yard material.
}
