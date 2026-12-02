import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import type { EnvironmentState } from '../core/types';
import { rod } from './geometry';

/** An open fabric tube suspended from a free-yaw hoop at the head of the launch. */
export function createWindsock(x:number, ground:number, z:number, staticGeometry:Group, pole:MeshStandardMaterial) {
  const mountY=ground+5.15;
  rod(staticGeometry,new Vector3(x,ground,z),new Vector3(x,mountY,z),.048,pole,.029,10);
  const vane=new Group();
  vane.name='marina-windsock-vane';
  vane.position.set(x,mountY,z);
  const hoop=new Mesh(new TorusGeometry(.25,.014,6,24),pole);
  hoop.rotation.y=Math.PI/2;
  hoop.position.x=.37;
  vane.add(hoop);
  for(const a of [0,2.094,4.189]){
    rod(vane,new Vector3(0,0,0),new Vector3(.37,.25*Math.cos(a),.25*Math.sin(a)),.009,pole,.009,5);
  }
  const points:number[]=[],colors:number[]=[],normals:number[]=[], uvs:number[]=[];
  const relaxed:number[]=[], ripple:number[]=[];
  const orange=new Color(0xc15f33),white=new Color(0xe8ddbc);
  const sectors=12, courses=10;
  // Duplicate vertices across stripes so the canvas color boundary is sharp.
  function vertex(course:number,sector:number,pigment:Color) {
    const u=course/courses, angle=sector/sectors*Math.PI*2;
    const radius=.25-.155*u, length=1.55;
    const py=radius*Math.cos(angle),pz=radius*Math.sin(angle);
    points.push(.37+u*length,py-.11*u*u,pz);
    normals.push(.155/length,Math.cos(angle),Math.sin(angle));
    uvs.push(u,sector/sectors);
    colors.push(pigment.r,pigment.g,pigment.b);
    // Positions relative to the taut shape. Bending the tube also turns its ring plane.
    const droop=u*1.23, arc=1.23;
    relaxed.push(length*(Math.sin(droop)/arc-u)+py*Math.sin(droop),
      length*(Math.cos(droop)-1)/arc+py*(Math.cos(droop)-1)+.11*u*u,0);
    ripple.push(0,.095*u*Math.sin(u*6),.105*u*Math.sin(u*4.7));
  }
  for(let i=0;i<courses;i++)for(let j=0;j<sectors;j++){
    const color=Math.floor(i/2)%2===0?orange:white;
    for(const [course,sector] of [[i,j],[i,j+1],[i+1,j+1],[i,j],[i+1,j+1],[i+1,j]]) vertex(course,sector,color);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=[new Float32BufferAttribute(relaxed,3),new Float32BufferAttribute(ripple,3)];
  const fabric=new MeshStandardMaterial({color:0xffffff,roughness:.98,side:DoubleSide,vertexColors:true});
  fabric.name='faded-woven-windsock';
  const sleeve=new Mesh(geometry,fabric);
  sleeve.name='windsock-sleeve';
  sleeve.castShadow=sleeve.receiveShadow=true;
  vane.add(sleeve);
  return {group:vane,update(env:EnvironmentState){
    const phase=(-.92*x+.38*z)*.16-env.time*.91;
    const wind=Math.min(1,Math.max(0,env.wind*(.88+.19*Math.sin(phase))));
    vane.rotation.y=Math.atan2(-.38,-.92)+wind*(.10*Math.sin(phase*.47)+.06*Math.sin(phase));
    sleeve.morphTargetInfluences![0]=1-wind;
    sleeve.morphTargetInfluences![1]=wind*(.55+.45*Math.sin(env.time*3.9));
  }};
}
