import { BufferGeometry, Float32BufferAttribute } from 'three';
import type { Node } from 'three/webgpu';
import { Fn, If, smoothstep as shaderStep, vec2 } from 'three/tsl';
import type { WorldLayout } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { VERGE_OAK } from './layout';
import { vergeSupportSampler } from './verge-deposits';

export const ROOTED_VERGE = {start:-26.8, end:-16.8, sidewalk:6.21, width:2.20} as const;
const {start,end,sidewalk,width}=ROOTED_VERGE;
const flat=(x:number)=>Math.max(0,Math.min(1,x));

/** The rooting front recedes around shallow scuffs along the back edge of the poured walk. */
export function stationCover(layout:WorldLayout,x:number,z:number) {
  const d=x-layout.roadX(z)-sidewalk;
  const extent=smoothstep(start,start+.35,z)*(1-smoothstep(end-.35,end,z))
    *smoothstep(-.04,.055,d)*(1-smoothstep(width-.50,width,d));
  const abrasion=.035+.075*(1+Math.sin(z*2.1+.65*Math.sin(z*.85)))
    +.16*Math.exp(-((z+21.68)**2)/.24)+.13*Math.exp(-((z+24.31)**2)/.12);
  const shade=1-smoothstep(2.1,6.9,Math.hypot(x-layout.roadX(VERGE_OAK.z)-VERGE_OAK.setback,z-VERGE_OAK.z));
  const cover=smoothstep(abrasion-.09,abrasion+.20,d)
    *(.94-.24*shade+.05*Math.sin(z*2.5+d*3)*Math.cos(d*4.2-z*.4));
  return {extent,cover:flat(cover),shade};
}

/** Evaluate the rooting field in the terrain BRDF without an extra ground texture sampler. */
export function stationCoverNode(layout: WorldLayout, world: Node, eastOffset: Node) {
  const oakX = layout.roadX(VERGE_OAK.z) + VERGE_OAK.setback;
  return Fn(() => {
    const coverage = vec2(0).toVar();
    const z = world.z, d = eastOffset.sub(sidewalk);
    If(z.greaterThan(start).and(z.lessThan(end)).and(d.greaterThan(-.04)).and(d.lessThan(width)), () => {
      const extent = shaderStep(start,start+.35,z).mul(shaderStep(end-.35,end,z).oneMinus())
        .mul(shaderStep(-.04,.055,d)).mul(shaderStep(width-.50,width,d).oneMinus());
      const scuff = (centre: number, variance: number) => z.sub(centre).pow2().div(-variance).exp();
      const abrasion = z.mul(2.1).add(z.mul(.85).sin().mul(.65)).sin().add(1).mul(.075).add(.035)
        .add(scuff(-21.68,.24).mul(.16)).add(scuff(-24.31,.12).mul(.13));
      const shade = shaderStep(2.1,6.9,world.xz.distance(vec2(oakX,VERGE_OAK.z))).oneMinus();
      const cover = shaderStep(abrasion.sub(.09),abrasion.add(.20),d)
        .mul(shade.mul(-.24).add(.94).add(z.mul(2.5).add(d.mul(3)).sin().mul(d.mul(4.2).sub(z.mul(.4)).cos()).mul(.05)));
      coverage.assign(vec2(cover.clamp(),extent));
    });
    return coverage;
  })();
}

// Pixel coordinates measured within three connected leaves of the CC0 Grass Medium 02 atlas.
// Each row follows a cross-section of the same photographed leaf from sheath toward tip.
const leafScans=[
  [[36,51,942],[36,56,770],[40,66,520],[47,80,290]],
  [[371,391,717],[378,400,600],[389,407,490],[400,412,375]],
  [[957,967,970],[939,963,800],[936,972,590],[939,967,350]],
];
type V=[number,number,number];
export function buildStationTurf(layout:WorldLayout,supports:BufferGeometry[]) {
  const rng=seededRandom(layout.seed+170531),ground=vergeSupportSampler(layout,supports,width+.35);
  const pos:number[]=[],uv:number[]=[],bend:number[]=[],index:number[]=[];
  const roots:V[]=[],around=Math.PI*2;
  let runners=0,leaves=0;
  function vertex(x:number,y:number,z:number,u:number,v:number,b:number) {
    const id=bend.length;pos.push(x,y,z);uv.push(u/1024,v/1024);bend.push(b);return id;
  }
  function lamina(x:number,y:number,z:number,a:number,length:number,half:number,rise:number,terminal:number,turn:number,scan:number) {
    const trace=leafScans[scan],cx=Math.cos(a),cz=Math.sin(a);
    const floorEnd=ground(x+length*(cx-cz*turn),z+length*(cz+cx*turn));
    if(!Number.isFinite(floorEnd))return;
    // The V-fold changes continuously from the sheath to the light-facing blade.
    // Distal sections can bend down almost to soil, while every sheath meets its node.
    const first=bend.length;
    for(let j=0;j<4;j++) {
      const t=j/3,curve=turn*length*t*t;
      const px=x+cx*length*t-cz*curve,pz=z+cz*length*t+cx*curve;
      const h=y+(floorEnd-y)*t+rise*4*t*(1-t)+terminal*t;
      const w=half*[.23,1,.76,.03][j],ridge=w*(1-t)*.39;
      const [left,right,row]=trace[j];
      if(j===0 || j===3) {
        vertex(px,h,pz,(left+right)*.5,row,t*.115);
      } else {
        vertex(px-cz*w,h,pz+cx*w,left,row,t*.115);
        vertex(px,h+ridge,pz,(left+right)*.5,row,t*.115);
        vertex(px+cz*w,h,pz-cx*w,right,row,t*.115);
      }
    }
    const k=first;
    index.push(k,k+1,k+2,k,k+2,k+3,
      k+1,k+4,k+2,k+4,k+5,k+2,k+2,k+5,k+3,k+5,k+6,k+3,
      k+4,k+7,k+5,k+5,k+7,k+6);
    leaves++;
  }
  function stem(x:number,y:number,z:number,xx:number,yy:number,zz:number) {
    const len=Math.hypot(xx-x,zz-z);if(len<.001)return;
    const acrossX=-(zz-z)/len*.0019,acrossZ=(xx-x)/len*.0019,k=bend.length;
    vertex(x+acrossX,y,z+acrossZ,372,705,0);vertex(x-acrossX,y,z-acrossZ,386,705,0);
    vertex(xx+acrossX,yy,zz+acrossZ,378,629,0);vertex(xx-acrossX,yy,zz-acrossZ,390,629,0);
    index.push(k,k+2,k+1,k+2,k+3,k+1);
  }
  // Jittered points are crowns, not isolated blade placements. Opposing stolons run along
  // the ground and root repeatedly. Established nodes carry alternating, overlapping fans.
  for(let row=0;row<67;row++)for(let col=0;col<16;col++) {
    const z=start+(row+.12+.76*rng())/67*(end-start);
    const x=layout.roadX(z)+sidewalk+(col+.12+.76*rng())/16*width;
    const c=stationCover(layout,x,z);
    if(rng()>c.extent*(.10+.86*c.cover))continue;
    const heading=rng()*around,branches=rng()<.58?3:2;
    for(let branch=0;branch<branches;branch++) {
      let a=heading+branch*around/branches+(rng()-.5)*.6,px=x,pz=z;
      const nodes=4+Math.floor(rng()*4);let py=ground(px,pz)+.0008;
      if(!Number.isFinite(py))continue;
      runners++;
      for(let node=0;node<nodes;node++) {
        const cover=stationCover(layout,px,pz);
        if(cover.extent<.03||px-layout.roadX(pz)<sidewalk+.035)break;
        roots.push([px,py,pz]);
        const leavesHere=2+(rng()<.7?1:0),stature=.62+.33*cover.cover+.22*rng();
        for(let leaf=0;leaf<leavesHere;leaf++) {
          const side=(node+leaf)%2?1:-1,angle=a+side*(.49+rng()*.95)+(leaf===2?Math.PI*.60:0);
          const length=(.048+.066*rng())*stature*(1+.16*cover.shade);
          lamina(px,py+.001,pz,angle,length,(.0028+.0023*rng())*stature,
            (.007+.023*rng())*stature,(.001+.016*rng())*stature,(rng()-.5)*.50,Math.floor(rng()*3));
        }
        a+=(rng()-.5)*.73;
        const step=.027+.041*rng(),xx=px+step*Math.cos(a),zz=pz+step*Math.sin(a);
        if(zz<=start||zz>=end||xx-layout.roadX(zz)<sidewalk+.035)break;
        const yy=ground(xx,zz)+.0008;if(!Number.isFinite(yy))break;
        stem(px,py,pz,xx,yy,zz);px=xx;py=yy;pz=zz;
      }
    }
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('bend',new Float32BufferAttribute(bend,1));g.setIndex(index);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  g.userData={runners,rootedNodes:roots.length,blades:leaves};
  return {geometry:g,roots,heightAt:ground};
}
