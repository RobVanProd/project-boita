import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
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

  // A one-off, metre-mapped layer records how this particular drive aisle is used.
  const scale=18,x0=-71,zTop=FORECOURT_MAX_Z;
  const canvas=document.createElement('canvas');
  canvas.width=38*scale;canvas.height=64*scale;
  const ctx=canvas.getContext('2d')!;
  ctx.setTransform(scale,0,0,-scale,-x0*scale,zTop*scale);
  function stain(x:number,z:number,rx:number,rz:number,strength:number){
    ctx.save();ctx.translate(x,z);ctx.scale(rx,rz);
    const grad=ctx.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,`rgba(39,36,28,${strength})`);grad.addColorStop(1,'rgba(48,42,35,0)');
    ctx.fillStyle=grad;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  // Oil spotting belongs under engines and around the outboard service bay.
  for(const slot of [-47.6,-42.1,-33.8,-22.8,-17.4,1.1,6.6]){
    for(let k=0;k<10;k++){
      const r=.06+.42*rng()**2;
      stain(-62.9+(rng()-.5)*1.1,slot+(rng()-.5)*.87,r*1.3,r,.22+.4*rng());
    }
    stain(-64.3,slot,2.28,1.05,.17);
  }
  for(let i=0;i<18;i++)stain(-46.8+(rng()-.5)*2.2,-26.6+(rng()-.5)*2.8,.12+rng()*.58,.12+rng()*.35,.13+rng()*.31);
  // Shallow crescent wheel scuffs from repeated entries and reversing into stalls.
  for(const slot of [-43,-34,-22,2]){
    for(let pass=0;pass<4;pass++){
      const z=slot+(rng()-.5)*.31;
      for(const wheel of [-.76,.76]){
        ctx.beginPath();ctx.moveTo(-61.5,z+wheel);ctx.bezierCurveTo(-56,z+wheel,-55.8+wheel,z+2.6,-54.8+wheel,z+7.3);
        ctx.strokeStyle=`rgba(48,44,38,${.026+.016*rng()})`;ctx.lineWidth=.18+.10*rng();ctx.stroke();
      }
    }
  }
  // Two generations of resurfacing have feathered corners and broken seams.
  const repairs=[
    [[-58.7,-14],[-55.9,-13.2],[-54.3,-10.5],[-54.9,-9.6],[-56.2,-9.1],[-58.5,-10.6],[-59.3,-12.5]],
    [[-48.9,-7.9],[-47.9,-8.2],[-46.4,-6.4],[-45.7,-5.1],[-46.4,-4.8],[-47.5,-5.6]],
    [[-62.2,-41.8],[-60.4,-41.7],[-59.9,-40.3],[-60.1,-38.7],[-61.1,-38.3],[-62.7,-40.1]],
  ];
  for(const polygon of repairs){
    ctx.beginPath();ctx.moveTo(polygon[0][0],polygon[0][1]);
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length];
      const count=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.17);
      for(let j=1;j<=count;j++)ctx.lineTo(a[0]+(b[0]-a[0])*j/count+(rng()-.5)*.13,a[1]+(b[1]-a[1])*j/count+(rng()-.5)*.13);
    }
    ctx.closePath();ctx.fillStyle='rgba(64,62,55,.32)';ctx.fill();
    ctx.strokeStyle='rgba(52,48,42,.19)';ctx.lineWidth=.06;ctx.stroke();
  }
  ctx.resetTransform();
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;texture.anisotropy=8;
  const dirt=new MeshStandardMaterial({map:texture,transparent:true,depthWrite:false,roughness:.95});
  dirt.name='forecourt-wheel-and-service-wear';
  const pos:number[]=[], tex:number[]=[], tri:number[]=[];
  for(let i=0;i<=32;i++){
    const z=FORECOURT_MIN_Z+i*2;
    for(const x of [x0,layout.roadX(z)-4.19]){pos.push(x,2.694,z);tex.push((x-x0)/38,(z-FORECOURT_MIN_Z)/64);}
    if(i<32){const a=i*2;tri.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));geo.setAttribute('uv',new Float32BufferAttribute(tex,2));
  geo.setIndex(tri);geo.computeVertexNormals();
  const surface=new Mesh(geo,dirt);surface.receiveShadow=true;group.add(surface);
}
