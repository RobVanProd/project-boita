import { outerTownFootprints } from './outer-waterfront';
import { BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import type { WorldLayout } from '../core/types';
import { seededRandom } from '../core/random';
import { batchStatic, box, quad, rod } from './geometry';
import { addGlazedShell } from './glazed-shell';

interface House { x:number; z:number; width:number; depth:number; floors:number; yaw:number }

/** A branch-sized alpha cluster for the distant crowns, with gaps between sprays. */
function canopyClusterMap(seed:number) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d')!,random=seededRandom(seed);
  const sprays=Array.from({length:38},(_,i)=>{
    const theta=random()*Math.PI*2,r=Math.sqrt(random());
    return {x:128+Math.cos(theta)*r*94,y:132+Math.sin(theta)*r*87,size:15+random()*14,lift:i%4/15};
  });
  ctx.strokeStyle='#867d64';ctx.lineWidth=2.5;
  for(const spray of sprays){ctx.beginPath();ctx.moveTo(128,191);ctx.quadraticCurveTo(130+(spray.x-128)*.43,162,spray.x,spray.y);ctx.stroke();}
  for(const s of sprays){
    for(let i=0;i<85;i++){
      const a=random()*Math.PI*2,r=Math.sqrt(random());
      const x=s.x+Math.cos(a)*s.size*r,y=s.y+Math.sin(a)*s.size*r*.70;
      const n=Math.round(154+random()*50+32*(1-y/256)+s.lift*65);
      ctx.fillStyle=`rgb(${n-8},${n},${n-20})`;
      ctx.beginPath();ctx.ellipse(x,y,1.8+random()*3.5,1.3+random()*2.5,a,0,Math.PI*2);ctx.fill();
    }
  }
  // Bark vertices use an opaque neutral texel in the map's otherwise unused corner.
  ctx.fillStyle='white';ctx.fillRect(0,0,12,12);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=4;return map;
}

export function createCoastalHinterland(layout:WorldLayout) {
  const seed=layout.seed+804;
  const rng=seededRandom(seed);
  const built=new Group();
  built.name='Coastal township and wooded headlands';
  const stucco=[0xc6bb9e,0xb7beaf,0xbcae99,0xd0c8ae].map(color=>new MeshStandardMaterial({color,roughness:.93}));
  const tin=new MeshStandardMaterial({color:0x797e72,roughness:.77,side:DoubleSide});
  const terra=new MeshStandardMaterial({color:0xa2775c,roughness:.89,side:DoubleSide});
  const glazing=new MeshStandardMaterial({color:0x596968,roughness:.42});
  const tank=new MeshStandardMaterial({color:0xb0c1b8,roughness:.65,metalness:.24});
  tin.name='outlying-weathered-tin';terra.name='outlying-clay-roof';glazing.name='outlying-shaded-openings';
  tank.name='elevated-water-tank';
  stucco.forEach((m,i)=>{m.name='coastal-stucco-'+i;});
  const houses:House[]=[];
  // Buildings group on three small streets. The far band sits inland behind the marina.
  for(const [cx,cz,count,yaw] of [[-257,-130,7,.34],[-198,-69,5,.28],[-74,-256,6,-.23],[-134,230,5,.72]]){
    const direction=new Vector3(Math.cos(yaw),0,Math.sin(yaw));
    for(let i=0;i<count;i++){
      const offset=(i-(count-1)/2)*15+(rng()-.5)*3;
      const side=(i%2===0?1:-1)*(7+rng()*5);
      houses.push({x:cx+direction.x*offset-direction.z*side,z:cz+direction.z*offset+direction.x*side,
        width:6+rng()*6,depth:6+rng()*3.5,floors:rng()>.62?2:1,yaw:-yaw+(rng()-.5)*.08});
    }
  }
  houses.push({x:-280,z:-104,width:17,depth:11,floors:5,yaw:-.3},{x:-253,z:-84,width:13,depth:10,floors:3,yaw:-.3});
  for(const [i,h] of houses.entries()){
    const house=new Group();
    house.position.set(h.x,layout.heightAt(h.x,h.z)-.18,h.z);house.rotation.y=h.yaw;built.add(house);
    const w=h.width/2,d=h.depth/2,eave=2.85*h.floors+.6,clad=stucco[i%4];
    const bays=Math.max(2,Math.floor(h.width/3));
    const centers=Array.from({length:bays},(_,k)=>w*2*((k+.5)/bays-.5));
    const windows=Array.from({length:h.floors},(_,f)=>({bottom:2.1+f*2.85-.665,top:2.1+f*2.85+.665,centers,width:1.07}));
    addGlazedShell(house,2*w,2*d,-.82,h.floors>2?eave-.16:eave,clad,glazing,windows,
      windows.map(row=>({...row,centers:[-d*.46,d*.46]})));
    if(h.floors>2){
      box(house,[2*w+.28,.40,2*d+.28],[0,eave+.04,0],clad);
      box(house,[w*.85,1.6,d*.5],[-w*.36,eave+.8,-d*.3],tin);
    }else{
      const r=eave+Math.min(w,d)*.57;
      const mat=i%5===0?terra:tin;
      const a=w+.42,b=d+.42,hip=Math.max(.26,a-b*.62);
      // A short flat ridge between the hipped ends catches light above the crowns.
      for(const side of [-1,1]){
        quad(house,[[-a,eave,side*b],[a,eave,side*b],[hip,r,0],[-hip,r,0]],mat);
        const g=new BufferGeometry();
        g.setAttribute('position',new Float32BufferAttribute([side*a,eave,-b,side*a,eave,b,side*hip,r,0],3));
        g.computeVertexNormals();house.add(new Mesh(g,mat));
      }
    }
  }
  // The town's water tank sits above the roofline, supported by a braced steel frame.
  const tower=new Group(),towerX=-208,towerZ=-115;
  tower.position.set(towerX,layout.heightAt(towerX,towerZ),towerZ);built.add(tower);
  for(let j=0;j<6;j++){
    const point=(index:number,r:number,y:number)=>new Vector3(r*Math.cos(index*Math.PI/3),y,r*Math.sin(index*Math.PI/3));
    rod(tower,point(j,3.45,-.5),point(j,2.25,21),.17,tank,.13);
    rod(tower,point(j,3.16,5),point(j+1,2.55,15.4),.074,tank,.074,5);
    rod(tower,point(j+1,3.16,5),point(j,2.55,15.4),.074,tank,.074,5);
  }
  rod(tower,new Vector3(0,-.3,0),new Vector3(0,22,0),.48,tank,.47,12);
  const drum=new Mesh(new CylinderGeometry(4.65,4.65,4.5,24),tank);
  drum.position.y=23.6;tower.add(drum);
  for(const [y,h] of [[21.37,2.70],[25.82,1.23]]){
    const cap=new Mesh(new SphereGeometry(1,24,12),tank);cap.scale.set(4.65,h,4.65);cap.position.y=y;tower.add(cap);
  }
  const rim=new Mesh(new TorusGeometry(4.69,.105,5,28),tank);
  rim.rotation.x=Math.PI/2;rim.position.y=21.7;tower.add(rim);

  const group=batchStatic(built);
  const positions:number[]=[], colors:number[]=[], indices:number[]=[], texCoords:number[]=[], normals:number[]=[];
  const pigment=new Color();
  function ring(x:number,y:number,z:number,rx:number,rz:number,start:number,shape:number[],color:Color,tone:number) {
    for(let i=0;i<shape.length;i++){
      const angle=i*2*Math.PI/shape.length+start;
      positions.push(x+rx*shape[i]*Math.cos(angle),y,z+rz*shape[i]*Math.sin(angle));
      texCoords.push(.02,.98);normals.push(Math.cos(angle),.08,Math.sin(angle));
      const value=tone*(.96+.04*shape[i]);
      colors.push(color.r*value,color.g*value,color.b*value);
    }
  }
  function join(a:number,b:number,n:number){
    for(let i=0;i<n;i++){
      const next=(i+1)%n;
      indices.push(a+i,b+i,a+next, a+next,b+i,b+next);
    }
  }
  function crown(x:number,y:number,z:number,r:number,h:number,shift:number){
    const count=6,phase=rng()*2*Math.PI;
    for(let k=0;k<count+2;k++){
      const a=phase+k*2*Math.PI/count,outer=k<count;
      const lobes=outer?.55:.19,spread=outer?.67:.78;
      const cx=x+Math.cos(a)*r*lobes+shift*.6,cz=z+Math.sin(a)*r*lobes;
      const cy=y+h*(outer?.42+.13*Math.sin(a*3):.66);
      const dx=Math.sin(a)*r*spread,dz=-Math.cos(a)*r*spread,dy=h*(outer?.39:.37);
      const base=positions.length/3;
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
        const across=u*2-1,vertical=v*2-1;
        positions.push(cx+across*dx+.17*shift*vertical,cy+vertical*dy,cz+across*dz);
        // Virtual crown normals keep illumination continuous across overlapping sprays.
        const n=new Vector3(Math.cos(a)*.58+across*Math.sin(a)*.43,.64+v*.72,Math.sin(a)*.58-across*Math.cos(a)*.43).normalize();
        normals.push(n.x,n.y,n.z);texCoords.push(.055+u*.89,.055+v*.89);
        const shade=(outer?.91:.98)*(.94+v*.08);
        colors.push(pigment.r*shade,pigment.g*shade,pigment.b*shade);
      }
      // The outward-facing normal follows the branch mass, independent of camera angle.
      indices.push(base,base+1,base+2,base,base+2,base+3);
    }
  }
  let treeCount=0;
  for(let stand=0;stand<160;stand++){
    const onKey=stand>=118&&stand<129,outer=stand>=129;
    const zone=stand%4;
    let cx=-685+rng()*511,cz=-685+rng()*1260;
    if(zone===1){cz=-780+rng()*575;cx=-184+rng()*201;}
    if(zone===2){cz=190+rng()*470;cx=-180+rng()*193;}
    if(zone===3){cz=-275+rng()*432;cx=-350+rng()*162;}
    if(onKey){cx=88+rng()*100;cz=-264+rng()*65;}
    if(outer){cx=30+rng()*350;cz=-742+.095*(cx-192)+(stand%3===0?-1:1)*(29+rng()*13);}
    const spread=onKey?8+rng()*10:9+rng()*25, trees=10+Math.floor(rng()*16);
    const pines=rng()>.42;
    for(let j=0;j<trees;j++){
      const angle=rng()*Math.PI*2, radius=spread*Math.sqrt(rng());
      const x=cx+radius*Math.cos(angle),z=cz+radius*Math.sin(angle)*1.3;
      if(onKey){
        if(layout.heightAt(x,z)<.86 || (x>137&&x<202&&z>-249&&z<-181) || (x>118&&x<173&&z<-247))continue;
        // Leave the road reserve and bridge approach clear.
        if(Math.abs(z-(-155-(x+34)*70/170))<6.2&&x<140)continue;
      }
      if(outer&&(layout.heightAt(x,z)<.85||outerTownFootprints.some(h=>Math.abs(h.x-x)<h.width*.55+3&&Math.abs(h.z-z)<h.depth*.55+3)))continue;
      if(!outer&&!onKey&&((z>185&&z<520&&x>-178) || x>layout.shoreX(z)-8 || (Math.abs(z)<188&&x>-157) || x< -711 || (Math.abs(z)>850&&x< -267)))continue;
      if(Math.hypot(x-towerX,z-towerZ)<10||houses.some(h=>Math.abs(h.x-x)<h.width*.65+4&&Math.abs(h.z-z)<h.depth*.65+4))continue;
      const y=layout.heightAt(x,z),height=((pines?9:6)+rng()*7)*(onKey||outer?.70:1);
      const base=positions.length/3, stem=[1,1,1,1,1];
      pigment.setHex(0x62594a);
      ring(x,y-.3,z,.19,.19,.4,stem,pigment,.88);
      ring(x+.15,y+height*.72,z,.13,.13,.4,stem,pigment,.98);join(base,base+5,5);
      pigment.setHex(pines?0x60734b:0x71805a).multiplyScalar(.76+.38*rng());
      const width=pines?height*(.19+.035*rng()):height*(.31+.04*rng());
      if(pines){
        const branchSide=rng()>.5?-1:1;
        crown(x+branchSide*.66*width,y+.56*height,z,width*.74,height*.22,-branchSide*.13*width);
        crown(x-.18*branchSide*width,y+.69*height,z,width,height*.31,-branchSide*.14*width);
      }else{
        crown(x+.34*width,y+.27*height,z,width*.80,height*.62,-.10*width);
        crown(x-.43*width,y+.33*height,z,width*.78,height*.67,-.13*width);
      }
      treeCount++;
    }
  }
  const trees=new BufferGeometry();
  trees.setAttribute('position',new Float32BufferAttribute(positions,3));
  trees.setAttribute('color',new Float32BufferAttribute(colors,3));
  trees.setAttribute('normal',new Float32BufferAttribute(normals,3));trees.setAttribute('uv',new Float32BufferAttribute(texCoords,2));
  trees.setIndex(indices);trees.computeBoundingSphere();
  const leaves=new MeshStandardMaterial({map:canopyClusterMap(seed+45),alphaTest:.31,side:DoubleSide,vertexColors:true,roughness:1});
  leaves.name='outlying-salt-pine-and-live-oak';
  const belt=new Mesh(trees,leaves);belt.name='wooded-headland-stands';belt.receiveShadow=true;group.add(belt);
  return {group,asset:{id:'coastal-hinterland',kind:'distant-scenery',source:'Original low coastal township, water tower and seeded pine/oak stands in src/world/backcountry.ts',license:'Project original',version:'1',seed,count:treeCount+houses.length+1}};
}
