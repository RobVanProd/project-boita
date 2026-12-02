import { cos, float, sin } from 'three/tsl';
import type { Node } from 'three/webgpu';

const key={x:141,z:-233,rx:72,rz:46,slant:.14};

// A second barrier island sits across the open inlet. Its soft beach profile
// is shared by the land mesh and the water column at its offshore edge.
export function outerIslandDepth(x:number,z:number){
  const u=(x-192)/235,v=(z+742-.095*(x-192))/64;
  const edge=u*u+v*v+.035*Math.sin(x*.051+z*.012)+.026*Math.cos(z*.080);
  return Math.max((edge-.94)*13,-3.4+.45*Math.sin(x*.041+z*.023));
}

export function harborKeyDepth(x:number,z:number){
  const dx=x-key.x,dz=z-key.z-dx*key.slant;
  const radius=Math.hypot(dx/key.rx,dz/key.rz)+.033*Math.sin(z*.11)+.025*Math.sin(x*.13);
  const ridge=-3.2+.40*Math.sin(x*.063+z*.026);
  return Math.min(Math.max((radius-.90)*9.5,ridge),outerIslandDepth(x,z));
}

export function harborKeyDepthNode(x:Node,z:Node){
  const dx=x.sub(key.x),dz=z.sub(key.z).sub(dx.mul(key.slant));
  const u=dx.div(key.rx),v=dz.div(key.rz);
  const radius=u.mul(u).add(v.mul(v)).sqrt()
    .add(sin(z.mul(.11)).mul(.033)).add(sin(x.mul(.13)).mul(.025));
  const ridge=float(-3.2).add(sin(x.mul(.063).add(z.mul(.026))).mul(.40));
  const outerX=x.sub(192).div(235),outerZ=z.add(742).sub(x.sub(192).mul(.095)).div(64);
  const outer=outerX.mul(outerX).add(outerZ.mul(outerZ))
    .add(sin(x.mul(.051).add(z.mul(.012))).mul(.035)).add(cos(z.mul(.080)).mul(.026));
  const outerDepth=outer.sub(.94).mul(13).max(float(-3.4).add(sin(x.mul(.041).add(z.mul(.023))).mul(.45)));
  return radius.sub(.90).mul(9.5).max(ridge).min(outerDepth);
}
