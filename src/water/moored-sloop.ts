import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { batchStatic, box, rod } from '../world/geometry';
import type { WorldSystem } from '../core/types';
import { sampleWaveHeight } from './waves';

type Point = [number,number,number];

/** Eight-metre cruiser, riding against two lines on the south side of the outer finger. */
export function createMooredSloop():WorldSystem {
  const group=new Group(), model=new Group();
  const finish=(color:number,roughness:number,metalness=0)=>new MeshStandardMaterial({color,roughness,metalness,side:DoubleSide});
  const hull=finish(0x243e49,.37), topsides=finish(0xdcd7c6,.62), wood=finish(0x86694f,.79);
  const rig=finish(0x999d97,.45,.68), canvas=finish(0x514b3d,.91);
  const rope=finish(0x988b6d,.94), glass=finish(0x394e51,.25,.24);
  group.name='Sloop on marina lines';group.userData.assetId='moored-sloop';
  function spar(a:Point,b:Point,r:number,mat:MeshStandardMaterial,r2=r){
    return rod(model,new Vector3(...a),new Vector3(...b),r,mat,r2,7);
  }
  // Loft the keel, bilge, boot stripe and deck from a single set of hull stations.
  const sternToBow=[[-3.7,.84,.73],[-3.2,1.11,.71],[-1.7,1.32,.70],[0,1.34,.73],[1.5,1.15,.80],[2.7,.78,.91],[3.59,.31,1.02],[4.05,.025,1.10]];
  const p:number[]=[], colors:number[]=[];
  function triangle(a:Point,b:Point,c:Point,color:Color){p.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(...color.toArray());}
  let prev:Point[]=[];
  for(const [z,w,h] of sternToBow){
    const points:Point[]=[[-w,h,z],[-w*.995,h-.065,z],[-w*.82,.08,z],[-w*.78,.005,z],[0,-.61*w,z],
      [w*.78,.005,z],[w*.82,.08,z],[w*.995,h-.065,z],[w,h,z]];
    const paint=[topsides.color,hull.color,topsides.color,hull.color,hull.color,topsides.color,hull.color,topsides.color];
    if(prev.length){
      for(let j=0;j<8;j++){triangle(prev[j],prev[j+1],points[j],paint[j]);triangle(prev[j+1],points[j+1],points[j],paint[j]);}
      triangle(prev[0],points[0],prev[8],topsides.color);triangle(prev[8],points[0],points[8],topsides.color);
    }else{
      for(let j=1;j<8;j++) triangle(points[0],points[j+1],points[j],hull.color);
    }
    prev=points;
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(p,3));g.setAttribute('color',new Float32BufferAttribute(colors,3));g.computeVertexNormals();
  const painted=new MeshStandardMaterial({vertexColors:true,roughness:.47,side:DoubleSide});
  const shell=new Mesh(g,painted);shell.castShadow=shell.receiveShadow=true;model.add(shell);
  box(model,[1.67,.44,2.86],[0,.90,.16],topsides,.19);
  box(model,[1.56,.08,2.58],[0,1.125,.16],topsides,.065);
  for(const side of [-1,1]){
    for(const z of [-.59,.22,.94])box(model,[.035,.15,.49],[side*.831,1.00,z],glass,.045);
    box(model,[.26,.12,1.53],[side*.75,.78,-2.34],wood,.045);
    let last:Point|undefined;
    for(const [x,z,y] of [[.88,-3.28,.72],[1.27,-1.55,.71],[1.26,.65,.76],[.91,2.21,.86],[.29,3.56,1.02]]){
      const top:Point=[side*x,y+.49,z];
      spar([side*x,y,z],top,.018,rig);if(last)spar(last,top,.011,rig);last=top;
    }
    spar([side*1.14,.76,-.16],[0,8.8,.55],.012,rig);
    spar([side*.8,.74,-3.52],[0,9.28,.56],.013,rig);
    for(const z of [-1.85,.68]){
      const fender=spar([side*1.35,.60,z],[side*1.41,.16,z],.11,topsides,.095);
      fender.name='Hanging fender';
      spar([side*1.28,.86,z],[side*1.35,.60,z],.013,rope);
    }
  }
  box(model,[1.25,.05,.53],[0,.765,-2.92],wood,.024);
  box(model,[.63,.065,.55],[0,1.195,.77],glass,.045);
  spar([0,1.14,.54],[0,9.33,.57],.059,rig,.033);
  spar([0,2.26,.48],[0,2.18,-2.93],.083,rig,.058);
  // A stowed mainsail is scalloped between its ties. The foresail is rolled on its stay.
  for(let i=0;i<9;i++){
    const z=.45-i*.37,r=.145-i*.007;
    spar([0,2.31,z],[0,2.27,z-.38],r,canvas,r*.86);
    spar([0,2.31,z-.26],[0,2.31,z-.29],r*1.03,rope);
  }
  spar([0,1.10,3.89],[0,9.12,.57],.065,topsides,.028);
  spar([-.85,5.63,.51],[.85,5.63,.51],.029,rig);
  const vessel=batchStatic(model);vessel.rotation.order='YXZ';group.add(vessel);
  const links:Array<{line:Mesh;fixed:Vector3;fairlead:Vector3}>=[];
  for(const [x,z,bow] of [[49,41.2,2.9],[59,41.2,-3.3]]){
    const fixed=new Vector3(x,1.21,z);
    const line=rod(group,new Vector3(),new Vector3(0,1,0),.024,rope);
    links.push({line,fixed,fairlead:new Vector3(bow>0 ? .57 : .93,bow>0 ? .95 : .74,bow)});
  }
  const attachment=new Vector3(), delta=new Vector3(), up=new Vector3(0,1,0);
  return {group,assets:[{id:'moored-sloop',kind:'boat',source:'Original hull loft, cabin, standing rigging and furled sails',
    license:'Project original',version:'1',seed:0,dimensions:[2.84,10.12,7.75],count:1}],update({time,wind}){
    const x=54+.13*Math.sin(.27*time), z=38.82+.06*Math.sin(.33*time);
    const bow=sampleWaveHeight(x-3.3,z,time,wind), stern=sampleWaveHeight(x+3.3,z,time,wind);
    const port=sampleWaveHeight(x,z-1.2,time,wind), starboard=sampleWaveHeight(x,z+1.2,time,wind);
    vessel.position.set(x,(bow+stern+port+starboard)/4,z);
    vessel.rotation.set(-Math.atan2(bow-stern,6.6),-Math.PI/2+.018*Math.sin(.26*time),Math.atan2(starboard-port,2.4)*.72,'YXZ');
    vessel.updateMatrix();
    for(const {line,fixed,fairlead} of links){
      attachment.copy(fairlead).applyMatrix4(vessel.matrix);
      delta.subVectors(attachment,fixed);line.position.copy(fixed).lerp(attachment,.5);
      line.scale.y=delta.length();line.quaternion.setFromUnitVectors(up,delta.normalize());
    }
  }};
}
