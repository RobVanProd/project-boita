import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { seededRandom, smoothstep } from '../core/random';

const cuts = [
  [.48,.119,.089,.468], [.56,.143,.107,.458], [.64,.153,.114,.456], [.71,.165,.122,.451],
  [.78,.182,.126,.437], [.827,.194,.112,.420], [.856,.193,.099,.412], [.878,.162,.085,.406],
  [.900,.106,.070,.401], [.920,.059,.056,.395],
];
function cut(y:number) {
  const hi=cuts.findIndex(row=>row[0]>=y);
  if(hi<1)return cuts[hi===0?0:cuts.length-1];
  const a=cuts[hi-1],b=cuts[hi],t=(y-a[0])/(b[0]-a[0]);
  return b.map((n,i)=>a[i]+(n-a[i])*t);
}
const ridge=(x:number,w:number)=>Math.exp(-((x/w)**2));
function body(a:number,y:number,offset=0){
  const [,w,d,z]=cut(y),u=Math.sin(a),f=Math.cos(a),x=u*w,front=Math.max(0,f);
  const rib=.005*ridge(y-.700-.17*x,.012)-.003*ridge(y-.712-.17*x,.011)
    +.007*ridge(y-.668+.19*x,.017)-.004*ridge(y-.649+.13*x,.013)
    +.004*ridge(y-.785-.34*Math.abs(x),.013);
  const shoulderBias=.008*u*Math.max(0,(y-.66)/.26);
  return new Vector3(x+.014*(y-.52)+u*offset,y+shoulderBias,z+f*(d+front*rib+offset));
}
export function garmentSurface(rows:number,segments:number,point:(v:number,a:number)=>Vector3) {
  const positions:number[]=[],uv:number[]=[],tri:number[]=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<=segments;j++){
    const v=i/rows,u=j/segments;positions.push(...point(v,(u-.5)*Math.PI*2).toArray());uv.push(u,v);
    if(i<rows&&j<segments){const k=i*(segments+1)+j;tri.push(k,k+1,k+segments+1,k+1,k+segments+2,k+segments+1);}
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setIndex(tri);g.computeVertexNormals();return g;
}
function stitchTexture() {
  const c=document.createElement('canvas');c.width=128;c.height=128;
  const ctx=c.getContext('2d')!,img=ctx.createImageData(128,128),rng=seededRandom(71112);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const grain=230+(rng()-.5)*20+(x%4===(y%4<2?1:2)?10:-3);
    img.data.set([grain,grain,grain,255],(y*128+x)*4);
  }
  ctx.putImageData(img,0,0);const t=new CanvasTexture(c);t.wrapS=t.wrapT=RepeatWrapping;t.repeat.set(8,4);t.colorSpace=SRGBColorSpace;t.anisotropy=4;return t;
}
export function fabricMesh(parent:Group,geometry:BufferGeometry,material:MeshStandardMaterial) {
  const mesh=new Mesh(geometry,material);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
export function addWorkShirt(driver:Group,shirt:MeshStandardMaterial){
  shirt.color.setHex(0x51544b);shirt.roughness=.97;shirt.map=stitchTexture();shirt.side=DoubleSide;
  fabricMesh(driver,garmentSurface(36,64,(v,a)=>body(a,.48+v*.44)),shirt);
  const rib=shirt.clone();rib.name='driver-ribbed-crewneck';rib.color.multiplyScalar(.76);
  fabricMesh(driver,garmentSurface(8,64,(v,a)=>{
    const y=.912+.009*v-.018*Math.max(0,Math.cos(a))**2;
    return body(a,y,.0025+.0017*Math.sin(v*Math.PI));
  }),rib);
}
export function sleeveGeometry(shoulder:Vector3,elbow:Vector3,side:number) {
  const axis=elbow.clone().sub(shoulder).normalize();
  const outward=new Vector3(side,0,0).addScaledVector(axis,-side*axis.x).normalize();
  const across=axis.clone().cross(outward).normalize();
  const geometry=garmentSurface(24,36,(v,a)=>{
    const t=-.11+v*.77,centre=shoulder.clone().lerp(elbow,t);
    const inset=1-smoothstep(0,.54,v);
    centre.x-=side*.048*inset; centre.y-=.006*inset;
    const x=Math.cos(a),z=Math.sin(a);
    const taper=.48+.52*smoothstep(0,.34,v);
    const r=(.080-.022*v)*taper+.0033*Math.sin(3*a+6*t)*Math.sin(Math.PI*v)+.002*Math.sin(13*t+2*a);
    const shoulderCap=.010*Math.max(0,x)*(1-v)**2;
    return centre.addScaledVector(outward,(r+shoulderCap)*x).addScaledVector(across,r*(.78+.15*v)*z)
      .addScaledVector(axis,.012*Math.cos(a)*v*v);
  });
  geometry.translate(-shoulder.x,-shoulder.y,-shoulder.z);
  return geometry;
}
