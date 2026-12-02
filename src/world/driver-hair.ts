import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, Ray, Vector3 } from 'three';
import { seededRandom, smoothstep } from '../core/random';
import { fabricMesh, garmentSurface } from './work-shirt';

const profile=[
  [-.075,.065,.084,-.008],[-.034,.073,.095,-.009],[0,.078,.103,-.003],[.036,.076,.102,-.005],
  [.065,.073,.099,-.006],[.083,.068,.090,-.009],[.101,.057,.072,-.007],[.114,.044,.052,-.005],
  [.125,.028,.034,-.004],[.132,.007,.009,-.001],[.133,0,0,0],
];
function section(y:number){
  const i=profile.findIndex(row=>row[0]>=y);
  if(i<=0)return profile[i===0?0:profile.length-1];
  const a=profile[i-1],b=profile[i],t=(y-a[0])/(b[0]-a[0]);return b.map((v,k)=>a[k]+(v-a[k])*t);
}
function scalp(v:number,a:number) {
  const f=Math.cos(a),s=Math.sin(a);
  const edge=-.056+.039*(1+f)+.043*smoothstep(.28,.80,f)
    -.017*Math.exp(-(((Math.abs(a)-1.06)/.16)**2))+.0024*Math.sin(a*17+.5)+.002*Math.sin(a*9);
  const rise=Math.sin(Math.min(1,v)*Math.PI*.5);
  const y=edge+(.133-edge)*rise;
  const [,w,d,cz]=section(y);
  const wave=.0025*Math.sin(11*a+3*v)+.0018*Math.cos(16*a-6*v);
  const bulge=1+.075*rise+.045*s*Math.max(0,f);
  // The photographic skull extends farther at its left temple; keep the part and the shell outside that surface.
  const temple=.010*Math.exp(-(((a+.77)/.64)**2+((y-.056)/.037)**2));
  return new Vector3(.003+.008*rise**3+(w*bulge+wave*(1-rise)+temple)*s,
    y+.006*s*rise*(1-rise),cz+(d+(wave+.003)*(1-rise)+temple)*f);
}
/** Keep the cut outside the actual scanned skull. Sample horizontal slices of the
 * indexed face only; a ray from inside the skull reaches skin before an outer ear. */
function fittedScalp(scan: BufferGeometry) {
  const pos = scan.getAttribute('position'), index = scan.getIndex();
  if (!index) throw Error('The driver scalp requires an indexed scan');
  const binHeight = .006;
  const slices = new Map<number, number[]>();
  for (let i = 0; i < index.count; i += 3) {
    const heights = [pos.getY(index.getX(i)), pos.getY(index.getX(i+1)), pos.getY(index.getX(i+2))];
    const low = Math.floor(Math.min(...heights) / binHeight), high = Math.floor(Math.max(...heights) / binHeight);
    for (let bin = low; bin <= high; bin++) {
      let triangles = slices.get(bin);
      if (!triangles) { triangles = []; slices.set(bin, triangles); }
      triangles.push(i);
    }
  }
  const ray = new Ray(), a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3();
  return (v: number, angle: number) => {
    const point = scalp(v, angle);
    ray.origin.set(.003, point.y, -.006);
    ray.direction.subVectors(point, ray.origin);
    const radius = ray.direction.length();
    if (radius < .00001) return point;
    ray.direction.divideScalar(radius);
    let skinRadius = Infinity;
    for (const i of slices.get(Math.floor(point.y / binHeight)) ?? []) {
      a.fromBufferAttribute(pos,index.getX(i)); b.fromBufferAttribute(pos,index.getX(i+1)); c.fromBufferAttribute(pos,index.getX(i+2));
      if (ray.intersectTriangle(a,b,c,false,hit)) skinRadius = Math.min(skinRadius,hit.distanceTo(ray.origin));
    }
    if (Number.isFinite(skinRadius)) {
      const clearance = .002 + .0015 * Math.sin(7*angle+2*v)**2;
      // The scan includes protruding ears. Keep the original lock behind the pinna
      // and blend onto the scanned cranium above it.
      const pinna = Math.hypot((point.z+.003)/.022,(point.y+.009)/.035);
      const fit = smoothstep(.83,1.14,pinna);
      if (radius < skinRadius+clearance) ray.at(radius+(skinRadius+clearance-radius)*fit,point);
    }
    return point;
  };
}
export function addDriverHair(head:Group,map:MeshStandardMaterial['map'], scan?:BufferGeometry){
  const surface = scan ? fittedScalp(scan) : scalp;
  const hair=new MeshPhysicalMaterial({color:0x30251d,map,roughness:.90,envMapIntensity:.37,specularIntensity:.16,side:DoubleSide});
  hair.name='driver-cropped-dark-hair';
  const scalpMesh=fabricMesh(head,garmentSurface(24,112,surface),hair);scalpMesh.name='driver-hairline';
  const rng=seededRandom(11272),pos:number[]=[],color:number[]=[],normals:number[]=[],tri:number[]=[];
  const locks=hair.clone();locks.map=null;locks.vertexColors=true;locks.name='driver-hair-locks';
  for(let i=0;i<1100;i++){
    const a=(rng()*2-1)*Math.PI,v=.008+.89*rng(),run=.072+.17*rng();
    const root=surface(v,a),toward=(a<-.28?-.14:.18)*(1-v)+.025*Math.sin(a*4),end=surface(Math.min(.995,v+run),a+toward);
    const axis=end.clone().sub(root).normalize(),normal=new Vector3(root.x,Math.max(.009,root.y-.02),root.z+.006).normalize();
    const wide=axis.clone().cross(normal).normalize(),width=.0007+.0016*rng();
    const crest=root.clone().lerp(end,.55).addScaledVector(normal,.0012+.0018*rng());
    const k=pos.length/3,shade=.62+rng()*.40;
    const tip=end.clone().addScaledVector(normal,.001+rng()*.003);
    for(const p of [root,crest.clone().addScaledVector(wide,width),crest.clone().addScaledVector(wide,-width),tip]){
      pos.push(...p.toArray());color.push(shade,shade*.95,shade*.9);
      normals.push(...new Vector3(p.x,Math.max(.002,p.y-.038),p.z+.006).normalize().toArray());
    }
    tri.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('color',new Float32BufferAttribute(color,3));g.setAttribute('normal',new Float32BufferAttribute(normals,3));g.setIndex(tri);
  fabricMesh(head,g,locks);
}
export function addBeardShadow(scan:Mesh) {
  if(Array.isArray(scan.material))return;
  const p=scan.geometry.getAttribute('position'),colors:number[]=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const cheek=-.054+.029*smoothstep(.022,.068,Math.abs(x));
    const chin=(1-smoothstep(cheek-.01,cheek+.009,y))*smoothstep(-.016,.056,z);
    const lipClear=Math.exp(-(((y+.045)/.011)**2+((x-.002)/.030)**2));
    const stipple=.75+.25*Math.sin(x*2700+y*600)*Math.cos(z*1100);
    const value=1-.52*chin*(1-.9*lipClear)*stipple;
    colors.push(value,value*.99+.01,value*.97+.03);
  }
  scan.material=scan.material.clone();(scan.material as MeshStandardMaterial).vertexColors=true;
  scan.geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
}
