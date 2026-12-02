import { DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { WorldLayout } from '../core/types';
import { batchStatic, box, quad, rod } from './geometry';
import { addGlazedShell } from './glazed-shell';

/** Two-lane tide bridge from the northern turnaround to a low working harbor. */
export function createHarbor(layout:WorldLayout) {
  const raw=new Group();raw.name='North inlet and marine supply wharf';
  const cement=new MeshStandardMaterial({color:0x9e9c88,roughness:.92,side:DoubleSide});
  const pavement=new MeshStandardMaterial({color:0x67665c,roughness:.96});
  const steel=new MeshStandardMaterial({color:0x788785,roughness:.72,metalness:.34});
  const ochre=new MeshStandardMaterial({color:0xa78455,roughness:.80,metalness:.24});
  const roof=new MeshStandardMaterial({color:0x777d77,roughness:.77,side:DoubleSide});
  const glass=new MeshStandardMaterial({color:0x566e74,roughness:.51});
  const fill=new MeshStandardMaterial({color:0x998c74,roughness:.98,side:DoubleSide});
  const light=new MeshStandardMaterial({color:0xc8c0a4,roughness:.85});
  [cement,pavement,steel,ochre,roof,glass,fill,light].forEach((m,i)=>m.name=['bridge-concrete','causeway-paving','harbor-steel','harbor-crane-ochre','harbor-sheet-metal','harbor-window-bands','causeway-riprap','harbor-painted-masonry'][i]);

  const start=new Vector3(layout.roadX(-155)+8.2,0,-155),end=new Vector3(136,0,-225);
  const tangent=end.clone().sub(start).normalize(),across=new Vector3(-tangent.z,0,tangent.x);
  const finishY=layout.heightAt(end.x,end.z)+.055;
  const point=(t:number,w:number,above=0)=>{
    const p=start.clone().lerp(end,t).addScaledVector(across,w);
    p.y=2.679*(1-t)+finishY*t+3.28*Math.sin(Math.PI*t)**1.18+above;
    return p;
  };
  const spans=9;
  for(let i=0;i<spans;i++){
    const a=i/spans,b=(i+1)/spans;
    const road=[point(a,-3.5),point(a,3.5),point(b,3.5),point(b,-3.5)].map(v=>v.toArray());
    quad(raw,road,pavement);
    for(const side of [-1,1]){
      const w=side*3.51;
      quad(raw,[point(a,w),point(b,w),point(b,w,-.59),point(a,w,-.59)].map(v=>v.toArray()),cement);
      rod(raw,point(a,w,-.65),point(b,w,-.65),.15,steel,.15,6);
      rod(raw,point(a,w,.16),point(b,w,.16),.16,cement,.16,5);
      rod(raw,point(a,w,.92),point(b,w,.92),.057,steel,.057,6);
      for(let j=0;j<5;j++)rod(raw,point(a+(b-a)*j/5,w,.17),point(a+(b-a)*j/5,w,.94),.044,steel,.044,5);
    }
    if(i===0||i===spans-1){
      for(const side of [-1,1]){
        const outer=(t:number)=>{const v=point(t,side*7.2);v.y=layout.heightAt(v.x,v.z)-.03;return v;};
        quad(raw,[point(a,side*3.6,-.08),point(b,side*3.6,-.08),outer(b),outer(a)].map(v=>v.toArray()),fill);
      }
    }
    if(i>0){
      rod(raw,point(a,-3.34,-.80),point(a,3.34,-.80),.32,cement,.32,5);
      for(const w of [-2.34,2.34]){
        const top=point(a,w,-.71),base=top.clone();base.y=layout.heightAt(base.x,base.z)-.5;
        if(base.y<top.y)rod(raw,base,top,.46,cement,.41,10);
      }
    }
  }
  // Small warehouses face the channel, with an apron and a timber loading wharf.
  function shed(x:number,z:number,w:number,d:number,h:number,mat:MeshStandardMaterial){
    const y=layout.heightAt(x,z),s=new Group();s.position.set(x,y-.05,z);raw.add(s);
    const centers:number[]=[];for(let sx=-w/2+2;sx<w/2;sx+=3.7)centers.push(sx);
    addGlazedShell(s,w,d,-1.5,h,mat,glass,[{bottom:2.28-.565,top:2.28+.565,width:2.28,centers}],[],[]);
    const eave=h+.10,ridge=eave+1.26;
    for(const sign of [-1,1]){
      quad(s,[[-w/2-.30,eave,sign*(d/2+.34)],[w/2+.30,eave,sign*(d/2+.34)],[w/2+.30,ridge,0],[-w/2-.30,ridge,0]],roof);
    }
    quad(s,[[-w/2,h,d/2],[w/2,h,d/2],[w/2,h,-d/2],[-w/2,h,-d/2]],mat);
  }
  shed(151,-224,13.2,8.0,3.8,light);shed(174,-231,16.5,8.5,4.4,steel);shed(191,-242,8,6,3.4,light);
  const dockZ=-188.5;
  box(raw,[38,.48,5.2],[159,1.17,dockZ],cement);
  for(let x=141;x<=177;x+=5.5)for(const z of [dockZ-2.1,dockZ+2.1]){
    const floor=layout.heightAt(x,z);
    rod(raw,new Vector3(x,Math.min(floor,0)-.3,z),new Vector3(x,1.54,z),.19,steel,.17,8);
  }
  box(raw,[4.6,.39,15],[156,1.13,-197.9],cement);
  for(const x of [149,154,159])box(raw,[3.8,2.1,2.0],[x,2.46,dockZ],x===154?ochre:steel);
  // A fixed dock derrick with a lattice boom, head sheave and dropped cable.
  const mast=new Vector3(163,1.38,dockZ-1.1),top=mast.clone().add(new Vector3(0,9.5,0));
  rod(raw,mast,top,.29,ochre,.17,8);
  const boom=mast.clone().add(new Vector3(0,4.4,0)),tip=boom.clone().add(new Vector3(7.1,4.1,4.4));
  const rail=new Vector3(-.18,.20,.1);
  for(const sign of [-1,1])rod(raw,boom.clone().addScaledVector(rail,sign),tip.clone().addScaledVector(rail,sign),.09,ochre,.06,6);
  for(let j=0;j<8;j++)rod(raw,boom.clone().lerp(tip,j/8).addScaledVector(rail,j%2?1:-1),boom.clone().lerp(tip,(j+1)/8).addScaledVector(rail,j%2?-1:1),.035,steel,.035,4);
  rod(raw,top,tip,.038,steel,.038,5);rod(raw,tip,tip.clone().add(new Vector3(0,-4.5,0)),.027,steel,.027,4);

  // A low cluster above the working waterfront gives scale to the key from offshore.
  for(const [x,z,w,d,h] of [[128,-253,12,8,12.5],[147,-254,11,8,17.5],[164,-257,8,6,11.8]]){
    const y=layout.heightAt(x,z),base=Math.max(0,y);
    const building=new Group();building.position.set(x,base,z);raw.add(building);
    const levels:number[]=[];for(let fy=2.5;fy<h-.7;fy+=2.95)levels.push(fy);
    const windows=levels.map(fy=>({bottom:fy-.465,top:fy+.465,centers:[0],width:w-.9}));
    let bottom=-1.6;
    for(const fy of levels){
      addGlazedShell(building,w,d,bottom,fy-.78,light,glass,windows);
      box(building,[w+.27,.16,d+.26],[0,fy-.70,0],cement);
      bottom=fy-.62;
    }
    addGlazedShell(building,w,d,bottom,h,light,glass,windows);
    quad(building,[[-w/2,h,d/2],[w/2,h,d/2],[w/2,h,-d/2],[-w/2,h,-d/2]],light);
    box(building,[w*.49,1.1,d*.58],[1,h+.54,0],roof);
  }
  return batchStatic(raw);
}
