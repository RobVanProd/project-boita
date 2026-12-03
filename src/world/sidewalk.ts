import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import type { Node } from 'three/webgpu';
import { createVergeDeposit } from './verge-deposits';
import { sidewalkFinish } from './ground-materials';
import { ROAD_SURFACE_Y } from './pavement';
import { PATH_START_Z } from './footpath';

export function addRoadsideWalk(raw:Group,layout:WorldLayout,wetness:Node) {
  const rng=seededRandom(layout.seed+4317);
  const finish=sidewalkFinish(wetness,ROAD_SURFACE_Y);
  const pos:number[]=[],uv:number[]=[],colors:number[]=[],index:number[]=[];
  type P=[number,number,number];
  function height(z:number,offset:number) {
    const end=Math.min(smoothstep(-71,-67.8,z),1-smoothstep(102.6,106,z));
    const crossing=smoothstep(2.7,4.3,Math.abs(z-75));
    const top=2.692+.122*end*crossing;
    // Crossfall sheds rain. A short flared apron meets the informal path at grade.
    const path=(1-smoothstep(.64,2.15,Math.abs(z-PATH_START_Z)))*smoothstep(4.88,6.21,offset);
    return top+.012*(offset-4.48)/1.75-.143*path;
  }
  function walkPoint(z:number,o:number,heightOffset=0):P {
    return [layout.roadX(z)+o,height(z,o)+heightOffset,z];
  }
  function face(v:P[],tone:number[],u0:number,v0:number,vertical=false){
    const k=pos.length/3;
    for(let i=0;i<4;i++){
      const [x,y,z]=v[i];pos.push(x,y,z);colors.push(tone[i],tone[i],tone[i]*.99);
      uv.push((vertical?z:x)/2.5+u0,(vertical?y:z)/2.5+v0);
    }
    index.push(k,k+1,k+2,k,k+2,k+3);
  }
  // Poured slab joints are shallow recesses, with a narrow bevel on each edge.
  // Each panel follows the curve and driveway grade in its own footprint.
  let start=-71;
  while(start<106-.05){
    const stop=Math.min(106,start+1.85+rng()*.42);
    const u0=rng()*2.8,v0=rng()*1.9,shade=.82+.15*rng(),lip=.012;
    const stations=[start+.006,start+.022,(start+stop)/2,stop-.022,stop-.006];
    const offsets=[4.46,4.49,4.62,5.86,6.17,6.21];
    const stamps=offsets.map((_,j)=>shade*(j===0?.83:j===1?.90:j===5?.73:j===4?.88:1));
    for(let i=0;i<stations.length-1;i++){
      const za=stations[i],zb=stations[i+1],da=i===0?-lip:0,db=i===3?-lip:0;
      for(let j=0;j<offsets.length-1;j++){
        const a=offsets[j],b=offsets[j+1];
        face([walkPoint(za,a,da),walkPoint(zb,a,db),walkPoint(zb,b,db),walkPoint(za,b,da)],
          [stamps[j],stamps[j],stamps[j+1],stamps[j+1]],u0,v0);
      }
      for(const o of [4.46,6.21]){
        const a=walkPoint(za,o,da),b=walkPoint(zb,o,db);
        face([a,b,[b[0],2.637,b[2]],[a[0],2.637,a[2]]],[.67,.67,.48,.48],u0,v0,true);
      }
    }
    // The division remains a real, darker joint even where both panels drop through the launch apron.
    face([walkPoint(start-.006,4.46,-.014),walkPoint(start+.006,4.46,-.014),walkPoint(start+.006,6.21,-.014),walkPoint(start-.006,6.21,-.014)],
      [.38,.38,.43,.43],u0,v0);
    start=stop;
  }
  // The curb follows the same dropped driveway instead of stopping on either side of it.
  for(let i=0;i<88;i++){
    const za=-71+i*177/88+.005,zb=-71+(i+1)*177/88-.005;
    const profile=(z:number)=>{
      const rise=(height(z,4.48)-2.692)/.122;
      return [[4.225,ROAD_SURFACE_Y-.002],[4.225,height(z,4.48)-.024],[4.255,height(z,4.48)+.016*rise],[4.442,height(z,4.48)+.016*rise],[4.466,height(z,4.48)-.010]];
    };
    const a=profile(za),b=profile(zb);
    for(let k=0;k<4;k++)face([[layout.roadX(za)+a[k][0],a[k][1],za],[layout.roadX(zb)+b[k][0],b[k][1],zb],
      [layout.roadX(zb)+b[k+1][0],b[k+1][1],zb],[layout.roadX(za)+a[k+1][0],a[k+1][1],za]],
      [k===0?.62:.84,k===0?.62:.84,.88,.88],.33,.72,k===0);
  }
  const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(index);geometry.computeVertexNormals();
  const walk=new Mesh(geometry,finish);walk.receiveShadow=true;raw.add(walk);

  // Wind and passing tyres gather leaves along the gutter. A few cross onto
  // the slabs. Curl the blades off the surface with a midrib and raised tips.
  const litterPositions:number[]=[], litterColors:number[]=[], litterIndices:number[]=[];
  const leafColors=['#73603b','#926735','#665234','#9d7741','#686139'].map(c=>new Color(c));
  for(let drift=0;drift<74;drift++){
    const centreZ=-66+rng()*167, length=.5+rng()*2.8, sidewalk=rng()<.36;
    const count=3+Math.floor(rng()**2*21), windAngle=rng()*Math.PI*2;
    for(let leaf=0;leaf<count;leaf++){
      const z=centreZ+(rng()-.5)*length;
      const o=sidewalk ? 5.99-rng()**2*1.4 : 4.17-rng()**2*.54;
      const x=layout.roadX(z)+o, y=sidewalk ? height(z,o)+.001 : 2.679;
      const angle=windAngle+(rng()-.5)*4.7, dx=Math.cos(angle), dz=Math.sin(angle);
      const span=.024+rng()*.054, breadth=span*(.23+rng()*.23), curl=.001+rng()*.010;
      const tint=leafColors[Math.floor(rng()*leafColors.length)], k=litterPositions.length/3;
      for(const [a,b,h,shade] of [[-span,0,.002,.72],[-span*.1,-breadth,0,.77],[span*.08,0,curl,1],[0,breadth,curl*.21,.84],[span*.91,breadth*.24,curl*.76,.90]]){
        litterPositions.push(x+dx*a-dz*b,y+h,z+dz*a+dx*b);
        litterColors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      }
      litterIndices.push(k,k+2,k+1,k,k+3,k+2,k+1,k+2,k+4,k+2,k+3,k+4);
    }
  }
  const litterGeo=new BufferGeometry();
  litterGeo.setAttribute('position',new Float32BufferAttribute(litterPositions,3));
  litterGeo.setAttribute('color',new Float32BufferAttribute(litterColors,3));
  litterGeo.setIndex(litterIndices);litterGeo.computeVertexNormals();
  const leafMaterial=new MeshStandardMaterial({vertexColors:true,roughness:.94,side:DoubleSide});
  leafMaterial.name='dry-leaves-at-the-curb';
  const litter=new Mesh(litterGeo,leafMaterial);litter.receiveShadow=true;raw.add(litter);
  const verge=createVergeDeposit(layout,[geometry],'slab');
  raw.add(verge.mesh);
  return verge.wetness;
}
