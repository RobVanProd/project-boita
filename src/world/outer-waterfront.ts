import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom } from '../core/random';
import { batchStatic, box } from './geometry';

type Building = readonly [x:number, z:number, width:number, depth:number, floors:number, style:number];
// Two streets run along the sheltered side of the outer key. A channel between
// islands keeps the larger apartment buildings well behind the working piers.
const waterfront: Building[] = [
  [44,-774,12,9,3,0],[62,-755,15,10,4,1],[83,-733,21,10,3,2],
  [89,-761,15,13,7,0],[122,-753,16,12,5,1],[144,-770,17,14,10,2],
  [166,-744,15,12,8,0],[165,-779,13,14,12,1],[186,-759,12,10,5,0],
  [206,-777,18,14,8,2],[220,-751,16,15,11,1],[243,-770,13,13,14,0],
  [258,-747,20,11,6,2],[275,-762,15,12,8,1],[296,-750,19,11,5,0],
  [308,-730,17,11,4,2],[337,-741,13,12,6,1],[354,-725,17,10,3,2],
];
export const outerTownFootprints=waterfront.map(([x,z,width,depth])=>({x,z,width,depth}));

function facade(seed:number,finish:string){
  const random=seededRandom(seed);
  const paint=document.createElement('canvas'),illumination=document.createElement('canvas');
  paint.width=illumination.width=512;paint.height=illumination.height=384;
  const day=paint.getContext('2d')!,night=illumination.getContext('2d')!;
  day.fillStyle=finish;day.fillRect(0,0,512,384);night.fillStyle='black';night.fillRect(0,0,512,384);
  for(let row=0;row<6;row++)for(let col=0;col<8;col++){
    const x=col*64,y=row*64,tone=random();
    day.fillStyle='rgba(62,52,46,.12)';day.fillRect(x,y,64,3);
    day.fillStyle='rgba(255,248,227,.26)';day.fillRect(x,y+3,64,2);
    day.fillStyle='#736f64';day.fillRect(x+5,y+9,54,37);
    const tint=day.createLinearGradient(x,y+10,x+9,y+43);
    tint.addColorStop(0,tone<.35?'#809697':'#73878c');
    tint.addColorStop(1,tone<.42?'#46585a':'#48545b');
    day.fillStyle=tint;day.fillRect(x+7,y+10,50,33);
    if(random()<.68){
      day.fillStyle=['#c3beb1','#a5adab','#d1c2a9'][Math.floor(random()*3)];
      day.fillRect(x+7,y+10,20+random()*25,4+random()*22);
    }
    day.fillStyle='#b4ada0';day.fillRect(x+30,y+9,2,35);day.fillRect(x+4,y+44,56,3);
    if(random()<.30){
      night.fillStyle=['#d6a467','#a99274','#ebcf9d','#a2a7a0'][Math.floor(random()*4)];
      night.fillRect(x+7,y+11,22,31);if(random()>.3)night.fillRect(x+33,y+11,23,31);
    }
    if(random()<.11){day.fillStyle='#8a867c';day.fillRect(x+43,y+49,14,7);}
  }
  function tiled(c:HTMLCanvasElement){
    const t=new CanvasTexture(c);t.wrapS=t.wrapT=RepeatWrapping;t.colorSpace=SRGBColorSpace;t.anisotropy=4;return t;
  }
  return new MeshStandardMaterial({map:tiled(paint),emissiveMap:tiled(illumination),emissive:0xffece0,
    emissiveIntensity:0,roughness:.81,metalness:.04});
}

export function createOuterWaterfront(layout:WorldLayout) {
  const raw=new Group();raw.name='Outer key waterfront';
  const finishes=['#c9c2ac','#c3c8c4','#ac9c88'].map((c,i)=>facade(layout.seed+317+i,c));
  finishes.forEach((m,i)=>{m.name='outer-key-apartment-facade-'+i;});
  const coping=new MeshStandardMaterial({color:0xc3bda9,roughness:.89});coping.name='outer-key-limestone';
  const roof=new MeshStandardMaterial({color:0x85847a,roughness:.90});roof.name='outer-key-weathered-roofs';
  const glazing=new MeshStandardMaterial({color:0x648081,roughness:.42,metalness:.18});glazing.name='outer-key-glazed-railings';
  function storeys(parent:Group,w:number,d:number,floors:number,floorY:number,style:number,balconies:boolean){
    const pitch=3.08,top=floorY+floors*pitch,low=balconies?.62:floorY+.12,high=top-.12;
    const pos:number[]=[],uv:number[]=[],ix:number[]=[];
    const bays=(span:number)=>Math.max(2,Math.round(span/3.05))/8;
    // Retain the original texture phase even where an actual balcony cuts into the facade.
    function wall(ax:number,az:number,bx:number,bz:number,y0:number,y1:number,u0:number,u1:number){
      if(y1<=y0)return;
      const k=pos.length/3,v0=(y0-floorY)/(6*pitch),v1=(y1-floorY)/(6*pitch);
      pos.push(ax,y0,az,bx,y0,bz,bx,y1,bz,ax,y1,az);
      uv.push(u0,v0,u1,v0,u1,v1,u0,v1);ix.push(k,k+1,k+2,k,k+2,k+3);
    }
    const front=d/2,back=front-1.65,half=w/2;
    function frontPanel(x0:number,x1:number,y0:number,y1:number,z=front){
      wall(x0,z,x1,z,y0,y1,(x0/w+.5)*bays(w),(x1/w+.5)*bays(w));
    }
    // Emit just the exposed boundary of each slab. A full box extends its
    // soffit through the masonry, where it can share a far-depth bin with
    // the exterior wall immediately in front of it.
    type Point = [number, number, number];
    const panels = new Map<MeshStandardMaterial, {positions: number[]; indices: number[]}>();
    function face(material: MeshStandardMaterial, points: Point[]) {
      let batch = panels.get(material);
      if (!batch) { batch = {positions: [], indices: []}; panels.set(material, batch); }
      const i = batch.positions.length / 3;
      for (const point of points) batch.positions.push(...point);
      batch.indices.push(i,i+1,i+2,i,i+2,i+3);
    }
    function horizontal(x0:number,x1:number,z0:number,z1:number,y:number,up:boolean,material=coping) {
      const corners:Point[] = [[x0,y,z0],[x0,y,z1],[x1,y,z1],[x1,y,z0]];
      face(material,up?corners:corners.reverse());
    }
    function edge(x0:number,z0:number,x1:number,z1:number,y0:number,y1:number,material=coping) {
      face(material,[[x0,y0,z0],[x1,y0,z1],[x1,y1,z1],[x0,y1,z0]]);
    }
    let cursor=low;
    if(balconies)for(let f=2;f<=floors;f++){
      if(style===2&&f%2)continue;
      const by=floorY+pitch*(f-1),sill=by-.085,landing=by+.085,lintel=by+2.53;
      frontPanel(-half,half,cursor,sill);
      let start=-half;
      const width=w*(style===1?.93:.37);
      for(const side of (style===1?[0]:[-1,1])){
        const cx=side*w*.285,left=cx-width/2,right=cx+width/2;
        frontPanel(start,left,sill,lintel);
        const ceiling=lintel-.11, outer=front+1.05, innerGuard=outer-.07, railTop=landing+.62;
        frontPanel(left,right,landing,ceiling,back);
        wall(left,front,left,back,landing,ceiling,0,.06);
        wall(right,back,right,front,landing,ceiling,0,.06);

        // Overhanging part of the balcony slab has an exposed soffit. Its
        // floor continues into the recess up to the glass guard's inner edge.
        horizontal(left,right,front,outer,sill,false);
        horizontal(left,right,back,innerGuard,landing,true);
        edge(left,outer,right,outer,sill,landing);
        edge(left,front,left,outer,sill,landing);
        edge(right,outer,right,front,sill,landing);
        horizontal(left,right,back,front,ceiling,false);
        edge(left,front,right,front,ceiling,lintel);

        // The guard and slab share a front face boundary. The glass channel
        // bears on the slab; the joint has no interior bottom or top faces.
        edge(left,outer,right,outer,landing,railTop,glazing);
        edge(right,innerGuard,left,innerGuard,landing,railTop,glazing);
        edge(left,innerGuard,left,outer,landing,railTop,glazing);
        edge(right,outer,right,innerGuard,landing,railTop,glazing);
        horizontal(left,right,innerGuard,outer,railTop,true,glazing);
        start=right;
      }
      frontPanel(start,half,sill,lintel);cursor=lintel;
    }
    frontPanel(-half,half,cursor,high);
    wall(half,front,half,-front,low,high,0,bays(d));
    wall(half,-front,-half,-front,low,high,0,bays(w));
    wall(-half,-front,-half,front,low,high,0,bays(d));
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();
    const mesh=new Mesh(g,finishes[style]);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);
    const outX=half+.25, outZ=front+.25, roofY=top+.12;
    horizontal(-outX,outX,-outZ,outZ,roofY,true);
    // Only the cantilevered ring is visible below the roof coping.
    horizontal(-outX,outX,front,outZ,high,false);
    horizontal(-outX,outX,-outZ,-front,high,false);
    horizontal(-outX,-half,-front,front,high,false);
    horizontal(half,outX,-front,front,high,false);
    edge(-outX,outZ,outX,outZ,high,roofY);
    edge(outX,outZ,outX,-outZ,high,roofY);
    edge(outX,-outZ,-outX,-outZ,high,roofY);
    edge(-outX,-outZ,-outX,outZ,high,roofY);
    for (const [material,batch] of panels) {
      const geometry=new BufferGeometry();
      geometry.setAttribute('position',new Float32BufferAttribute(batch.positions,3));
      geometry.setIndex(batch.indices);geometry.computeVertexNormals();
      const surface=new Mesh(geometry,material);
      surface.castShadow=surface.receiveShadow=true;parent.add(surface);
    }
    return top;
  }
  for(const [i,[x,z,w,d,floors,style]] of waterfront.entries()){
    const b=new Group();raw.add(b);b.position.set(x,layout.heightAt(x,z)-.25,z);b.rotation.y=-.095+(i%3-1)*.045;
    box(b,[w+2.6,.86,d+2.4],[0,.19,0],coping);
    const lower=floors>8 ? floors-2 : floors;
    let top=storeys(b,w,d,lower,.54,style,true);
    if(lower<floors)top=storeys(b,w*.76,d*.80,floors-lower,top,style,false);
    box(b,[w*.38,1.65,d*.34],[w*.10,top+.945,-d*.12],roof);
    if(i===11)box(b,[w*.31,2.1,d*.29],[w*.10,top+2.82,-d*.12],coping);
  }
  const group=batchStatic(raw);group.userData.assetId='outer-key-waterfront';
  let light=-1;
  return {group,asset:{id:'outer-key-waterfront',kind:'distant-scenery',source:'Original apartment facades, setbacks, balconies and window lighting',license:'Project original',version:'1',seed:layout.seed,count:waterfront.length},
    update(weather:string){
      const strength=weather==='night'?.88:weather==='dusk'?.37:0;
      if(strength!==light){for(const m of finishes)m.emissiveIntensity=strength;light=strength;}
    }};
}
