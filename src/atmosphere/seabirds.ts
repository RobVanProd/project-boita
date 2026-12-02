import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import type { WorldLayout, WorldSystem } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Each station records span, height and the leading/trailing edge of a gull wing in metres.
function wing(side: number) {
  const stations = [[.06, .005, .10, -.105], [.23, .065, .105, -.12], [.41, .094, .075, -.105],
    [.49, .08, .052, -.108], [.58, .048, -.002, -.13], [.67, .014, -.095, -.148], [.715, -.005, -.155, -.158]];
  const p: number[] = [], colors: number[] = [], index: number[] = [];
  for (const [i, [x, y, front, rear]] of stations.entries()) {
    p.push(side*x,y,front, side*x,y+.016,(front+rear)*.5, side*x,y-.01,rear);
    const mantle = new Color(i < 4 ? '#a5afad' : i === 4 ? '#727d7e' : '#343b40');
    for (let j=0;j<3;j++) colors.push(...(j===2 && i < 5 ? new Color('#d8d9cb') : mantle).toArray());
    if (i) {
      for (let k=0;k<2;k++) {
        const a = (i-1)*3+k, b=a+3;
        const faces = [a,b,a+1,a+1,b,b+1];
        index.push(...(side>0 ? faces : faces.reverse()));
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(p,3)); g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.setIndex(index);g.computeVertexNormals();return g;
}

function body() {
  const parts: BufferGeometry[] = [];
  function part(x:number,y:number,z:number,rx:number,ry:number,rz:number,tint:string) {
    const g=new SphereGeometry(1,12,8); g.scale(rx,ry,rz);g.translate(x,y,z);
    const count=g.getAttribute('position').count;
    const rgb=new Float32Array(count*3), c=new Color(tint);
    for(let i=0;i<count;i++) c.toArray(rgb,i*3);
    g.setAttribute('color',new Float32BufferAttribute(rgb,3));parts.push(g);
  }
  part(0,0,0,.071,.069,.218,'#dddccf');
  part(0,.035,.167,.052,.057,.075,'#edeadd');
  part(0,.031,.244,.019,.013,.055,'#c79e58');
  part(0,.008,-.207,.078,.012,.098,'#b1b6b0');
  const g=mergeGeometries(parts)!;parts.forEach(p=>p.dispose());return g;
}

export function createSeabirds(layout:WorldLayout): WorldSystem {
  const rng=seededRandom(layout.seed+303), group=new Group();
  group.name='fishing-gulls';group.userData.assetId='shoreline-gulls';
  const plumage=new MeshStandardMaterial({vertexColors:true,roughness:.96,side:DoubleSide});
  const torso=body(), left=wing(-1), right=wing(1);
  const birds=Array.from({length:8},(_,i)=>{
    const seabird=new Group(), port=new Mesh(left,plumage), starboard=new Mesh(right,plumage);
    seabird.add(new Mesh(torso,plumage),port,starboard);group.add(seabird);
    // Three loose ranges: the jetty, the near sandbank, and the open inlet.
    const area=i<3 ? [44,49] : i<6 ? [93,115] : [66,-74];
    const rx=16+rng()*17, rz=24+rng()*22, speed=4.9+rng()*1.5;
    seabird.scale.setScalar(.91+rng()*.17);
    seabird.rotation.order='YXZ';seabird.name='coastal-gull-'+(i+1);
    return {seabird,port,starboard,area,rx,rz,rate:speed/Math.sqrt(rx*rz),
      phase:rng()*Math.PI*2, altitude:4+rng()*9, beat:2.45+rng()*.38};
  });
  return {group,assets:[{id:'shoreline-gulls',kind:'wildlife',source:'Original coastal gull mesh and flight paths',
    version:'1',license:'Project original',seed:layout.seed+303,count:birds.length}],update({time,wind}){
    for(const b of birds){
      const a=time*b.rate+b.phase, sa=Math.sin(a), ca=Math.cos(a);
      const dive=2*a+b.phase, x=b.area[0]+b.rx*ca, z=b.area[1]+b.rz*sa;
      const y=b.altitude+1.7*Math.sin(dive)+.65*Math.sin(.31*time+b.phase);
      const vx=-b.rx*b.rate*sa, vz=b.rz*b.rate*ca, speed=Math.hypot(vx,vz);
      const vy=3.4*b.rate*Math.cos(dive)+.2015*Math.cos(.31*time+b.phase);
      b.seabird.position.set(x,y,z);
      b.seabird.rotation.y=Math.atan2(vx,vz);
      b.seabird.rotation.x=-Math.atan2(vy,speed);
      b.seabird.rotation.z=-Math.atan2(b.rx*b.rz*b.rate**3/speed,9.81);
      // Flap in short bouts on the climb, then hold the cambered wings out to glide.
      const effort=smoothstep(-.16,.45,Math.sin(time*.85+b.phase*3)+vy*.82-wind*.25);
      const stroke=.12+effort*(.1+Math.sin(time*b.beat*2*Math.PI+b.phase)*.66);
      b.port.rotation.z=-stroke;b.starboard.rotation.z=stroke;
    }
  }};
}
