import {
  BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedInterleavedBuffer,
  InstancedMesh, InterleavedBufferAttribute, Matrix4, Object3D, Quaternion, Sphere, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, Fn, mat4, positionGeometry, positionPrevious, vec4 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { WorldLayout, WorldSystem } from '../core/types';
import { clamp, smoothstep } from '../core/random';

type Role = 'walker' | 'mechanic' | 'linehand' | 'speaker' | 'listener';
type Route = { surface: 'sidewalk' | 'workshop'; from: number; to: number; offset: number; speed: number; start: number };
type Person = {
  id: string; role: Role; scale: number; build: number; shirt: number; pants: number; shoes: number;
  skin: number; hair: number; style: 'cap' | 'bun' | 'crop' | 'ponytail'; phase: number;
  route?: Route; station?: [number, number, number, number];
};

const people: Person[] = [
  {id:'morning-commuter',role:'walker',scale:1.015,build:.95,shirt:0x447479,pants:0x595548,shoes:0x40352d,skin:0xb47b55,hair:0x362921,style:'crop',phase:.21,
    route:{surface:'sidewalk',from:-23,to:21,offset:5.27,speed:1.16,start:-36}},
  {id:'shore-resident',role:'walker',scale:.943,build:.97,shirt:0xb57155,pants:0x4c5355,shoes:0x756d60,skin:0xd9a580,hair:0x42322b,style:'ponytail',phase:.67,
    route:{surface:'sidewalk',from:33,to:67,offset:5.60,speed:1.04,start:13}},
  {id:'service-writer',role:'walker',scale:.979,build:1.10,shirt:0xc0b193,pants:0x40535c,shoes:0x574b42,skin:0xc68b67,hair:0x6c665e,style:'cap',phase:.37,
    route:{surface:'workshop',from:-35,to:-14,offset:-46.6,speed:.88,start:3}},
  {id:'outboard-mechanic',role:'mechanic',scale:1.035,build:1.07,shirt:0x4f696c,pants:0x354649,shoes:0x4e3a2a,skin:0xa97350,hair:0x35312c,style:'cap',phase:1.29,
    station:[-56.54,2.69,-19.76,Math.PI/2]},
  {id:'dock-linehand',role:'linehand',scale:.984,build:1.03,shirt:0xc59850,pants:0x505346,shoes:0x483e34,skin:0x875c48,hair:0x302a27,style:'bun',phase:2.31,
    station:[48.48,1.18,54.48,-2.55]},
  {id:'conversation-visitor',role:'speaker',scale:1.007,build:.93,shirt:0x7690a2,pants:0x505359,shoes:0x695247,skin:0xbb8666,hair:0x493c34,style:'crop',phase:.61,
    station:[54.7,1.18,67.82,1.22]},
  {id:'conversation-local',role:'listener',scale:.954,build:1.06,shirt:0xa86551,pants:0x656554,shoes:0x424440,skin:0xbd9175,hair:0x605950,style:'bun',phase:3.8,
    station:[56.03,1.18,68.20,-1.85]},
];

const TAU = 2*Math.PI;
const wrap = (x:number, period:number) => ((x%period)+period)%period;

function routePose(layout:WorldLayout, route:Route, t:number) {
  const length=route.to-route.from, ease=.8, travel=length/route.speed+ease, pause=3.6;
  const clock=wrap(t+route.start,2*(travel+pause)), back=clock>=travel+pause;
  const leg=back?clock-travel-pause:clock;
  // Ease into both stops. Turning on the spot is a separate action during the rest.
  let distance=length;
  if(leg<ease)distance=.5*route.speed*leg*leg/ease;
  else if(leg<travel-ease)distance=route.speed*(leg-.5*ease);
  else if(leg<travel)distance=length-.5*route.speed*(travel-leg)**2/ease;
  const along=back?route.to-distance:route.from+distance;
  const turn=smoothstep(travel+.55,travel+2.35,leg);
  const baseYaw=route.surface==='workshop'?0:Math.atan2(layout.roadX(along+.05)-layout.roadX(along-.05),.1);
  const yaw=baseYaw+(back?Math.PI:0)+Math.PI*turn;
  if(route.surface==='workshop')return {x:route.offset,y:2.69,z:along,yaw};
  // These two routes are between the entrance crossfalls and run along a single walking lane.
  return {x:layout.roadX(along)+route.offset,y:2.814+.012*(route.offset-4.48)/1.75,z:along,yaw};
}

function footPlacement(layout:WorldLayout,p:Person,side:number,t:number) {
  const route=p.route!,period=1.08*p.scale*(1.10/route.speed)**.42;
  const phase=wrap(t/period+p.phase+(side>0?.5:0),1),touch=t-phase*period;
  const stance=.63;
  const anchor=(time:number)=>{
    const pose=routePose(layout,route,time);
    const offset=side*.103*p.build*p.scale;
    return {x:pose.x+Math.cos(pose.yaw)*offset,y:pose.y,z:pose.z-Math.sin(pose.yaw)*offset,yaw:pose.yaw};
  };
  const a=anchor(touch+stance*.5*period);
  if(phase<=stance)return {...a,lift:0};
  const b=anchor(touch+(1+stance*.5)*period);
  const u=(phase-stance)/(1-stance),s=u*u*(3-2*u);
  const reach=Math.hypot(b.x-a.x,b.z-a.z),lift=.115*p.scale*clamp(reach/(period*route.speed),0,1)*Math.sin(Math.PI*u)**1.35;
  const dyaw=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
  return {x:a.x+(b.x-a.x)*s,y:a.y+(b.y-a.y)*s+lift,z:a.z+(b.z-a.z)*s,yaw:a.yaw+dyaw*s,lift};
}

// Rings are horizontal cross sections in the planes of the chin, chest, waist and garment hems.
// A positive Z offset carries the chin, brow and the toe of each shoe forward.
type Ring = [number,number,number,number];
function silhouette(rings:Ring[],sides:number) {
  const p:number[]=[],idx:number[]=[];
  for(const [y,rx,rz,z0] of rings)for(let j=0;j<sides;j++){
    const a=TAU*j/sides;
    p.push(rx*Math.cos(a),y,z0+rz*Math.sin(a));
  }
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides;
    idx.push(a,a+sides,b,b,a+sides,b+sides);
  }
  for(let j=1;j<sides-1;j++){
    const k=(rings.length-1)*sides;idx.push(0,j,j+1,k,k+j+1,k+j);
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));
  g.setIndex(idx);g.computeVertexNormals();return g;
}

const localUp=new Vector3(0,1,0);
const V=(x:number,y:number,z:number)=>new Vector3(x,y,z);
function bentJoint(start:Vector3,end:Vector3,first:number,second:number,pole:Vector3) {
  const axis=end.clone().sub(start);
  const d=Math.max(.001,axis.length());axis.multiplyScalar(1/d);
  const mid=clamp((d*d+first*first-second*second)/(2*d),0,first);
  const bend=Math.sqrt(Math.max(0,first*first-mid*mid));
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  return start.clone().addScaledVector(axis,mid).addScaledVector(pole,bend);
}

export function createPedestrians(layout:WorldLayout):WorldSystem {
  const group=new Group();group.name='Residents of Palmetto Bay';
  const fabric=new MeshStandardNodeMaterial({roughness:.89,metalness:.015});
  const column=(index:number)=>attribute('previousResidentColumn'+index,'vec4');
  fabric.positionNode=Fn(()=>{
    // r181 instances transform current local positions, but velocity needs last frame's instance as well.
    const previous=mat4(column(0),column(1),column(2),column(3));
    positionPrevious.assign(previous.mul(vec4(positionGeometry,1)).xyz);
    return positionGeometry;
  })();
  const geometries={
    head:silhouette([[0,.24,.29,.12],[.12,.36,.40,.095],[.32,.42,.46,.047],[.48,.48,.49,.014],[.65,.47,.49,-.012],[.84,.46,.46,-.032],[1,.27,.29,-.04]],18),
    torso:silhouette([[0,.44,.41,0],[.13,.47,.47,0],[.37,.445,.42,.01],[.70,.50,.49,.025],[.86,.47,.45,0],[.95,.32,.34,-.015],[1,.20,.26,-.025]],14),
    limb:silhouette([[-.5,.71,.72,0],[-.40,.95,.90,0],[-.16,1,1,0],[.27,.81,.85,.01],[.5,.65,.68,.015]],10),
    oval:new SphereGeometry(1,10,6),
    block:new RoundedBoxGeometry(1,1,1,1,.095),
    shoe:silhouette([[0,.46,.49,0],[.19,.50,.50,0],[.42,.48,.49,-.005],[.65,.43,.44,-.02],[1,.32,.29,-.15]],12),
    loop:new TorusGeometry(1,.071,5,16),
  };
  type Shape=keyof typeof geometries;
  const shapes=Object.keys(geometries) as Shape[];
  const batch={} as Record<Shape,InstancedMesh>;
  const history={} as Record<Shape,InstancedInterleavedBuffer>;
  const used={} as Record<Shape,number>;
  for(const shape of shapes){
    const mesh=new InstancedMesh(geometries[shape],fabric,shape==='oval'?245:shape==='limb'?140:75);
    mesh.name='residents-'+shape;mesh.count=0;mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const previous=new InstancedInterleavedBuffer(new Float32Array(mesh.instanceMatrix.array.length),16,1);
    previous.setUsage(DynamicDrawUsage);history[shape]=previous;
    for(let i=0;i<4;i++)mesh.geometry.setAttribute('previousResidentColumn'+i,new InterleavedBufferAttribute(previous,4,4*i));
    mesh.castShadow=mesh.receiveShadow=true;
    // This bound covers both sidewalk sections, the slips and repair shelter throughout the loop.
    mesh.boundingSphere=new Sphere(V(-2,3,22),91);
    batch[shape]=mesh;group.add(mesh);
  }
  batch.shoe.userData.wearers=people.map(p=>p.id);
  const piece=new Object3D(),frame=new Object3D(),matrix=new Matrix4(),rotation=new Quaternion(),paint=new Color();
  let first=true,lastTime=NaN,pendingHistory=false;
  function emit(shape:Shape,color:number,position:Vector3,scale:Vector3,quat?:Quaternion) {
    const mesh=batch[shape],i=used[shape]++;
    piece.position.copy(position);piece.scale.copy(scale);
    if(quat)piece.quaternion.copy(quat);else piece.quaternion.identity();
    piece.updateMatrix();matrix.multiplyMatrices(frame.matrix,piece.matrix);
    mesh.setMatrixAt(i,matrix);if(first)mesh.setColorAt(i,paint.setHex(color));
  }
  function rot(pitch:number,yaw=0,roll=0) { piece.rotation.set(pitch,yaw,roll,'YXZ');return rotation.copy(piece.quaternion); }
  function ell(color:number,x:number,y:number,z:number,rx:number,ry:number,rz:number) {
    emit('oval',color,V(x,y,z),V(rx,ry,rz));
  }
  function link(a:Vector3,b:Vector3,rx:number,rz:number,color:number) {
    const direction=b.clone().sub(a),length=direction.length();
    const q=rotation.setFromUnitVectors(localUp,direction.multiplyScalar(1/Math.max(.001,length)));
    emit('limb',color,a.clone().lerp(b,.5),V(rx,length,rz),q);
  }
  function pose(p:Person,t:number) {
    const s=p.scale,w=p.build,route=p.route;
    const root=route?routePose(layout,route,t):{x:p.station![0],y:p.station![1],z:p.station![2],yaw:p.station![3]};
    frame.position.set(root.x,root.y,root.z);frame.rotation.set(0,root.yaw,0);frame.scale.setScalar(s);frame.updateMatrix();
    const facing=Math.cos(root.yaw),sinYaw=Math.sin(root.yaw);
    const period=route?1.08*s*(1.10/route.speed)**.42:1;
    const stepAngle=TAU*(t/period+p.phase),breath=Math.sin(.89*t+p.phase)*.004;
    const before=route?routePose(layout,route,t-.05):root,after=route?routePose(layout,route,t+.05):root;
    const pace=route?Math.min(1,Math.hypot(after.z-before.z,after.x-before.x)/(.1*route.speed)):0;
    const work=p.role==='mechanic',coil=p.role==='linehand';
    const speaking=p.role==='speaker',listening=p.role==='listener';
    const task=Math.sin(t*2.3+p.phase),nod=Math.sin(t*1.21+p.phase);
    const hipY=.888+pace*(.012*Math.cos(2*stepAngle))-(work?.047:coil?.022:0);
    const sway=route?pace*.017*Math.sin(stepAngle):.014*Math.sin(t*.62+p.phase);
    const lean=work?.26+.035*task:coil?.12+.012*nod:route?.045*pace:.015*nod;
    const hip=V(sway,hipY,0);
    for(const side of [-1,1]){
      const fp=route?footPlacement(layout,p,side,t):undefined;
      const dx=fp?(fp.x-root.x)/s:0,dz=fp?(fp.z-root.z)/s:0;
      const heel=fp?V(facing*dx-sinYaw*dz,(fp.y-root.y)/s,sinYaw*dx+facing*dz):V(side*.119*w,0,side*(work?.095:coil?.10:.047));
      const footYaw=fp?fp.yaw-root.yaw:side*.08;
      const toe=heel.clone().add(V(Math.sin(footYaw)*.055,0,Math.cos(footYaw)*.055));
      emit('shoe',p.shoes,toe,V(.114,.116,.268),rot(0,footYaw));
      const ankle=heel.clone().add(V(0,.083,0)),leg=hip.clone().add(V(side*.102*w,0,0));
      const knee=bentJoint(leg,ankle,.442,.421,V(side*.055,0,1));
      link(leg,knee.clone().lerp(ankle,.038),.103*w,.106,p.pants);
      ell(p.pants,knee.x,knee.y,knee.z,.073*w,.075,.070);
      link(knee.clone().lerp(leg,.078),ankle,.084*w,.085,p.pants);
    }

    const chest=V(sway,hipY-.02,0),clavicle=V(sway,hipY+.50,.50*lean);
    emit('torso',p.shirt,chest,V(.49*w,.55,.307),rot(lean));
    emit('oval',p.pants,hip.clone().add(V(0,-.035,-.013)),V(.192*w,.148,.141));
    emit('oval',work?0x443f34:p.pants,hip.clone().add(V(0,.014,-.003)),V(.204*w,.028,.145));
    if(work||coil) {
      const pocket=clavicle.clone().add(V(-.101*w,-.13,.119));
      emit('block',work?0x3d5659:0x9d773f,pocket,V(.081,.069,.012),rot(lean));
    }
    const neck=clavicle.clone().add(V(0,.046,.011));
    ell(p.skin,neck.x,neck.y,neck.z,.060,.083,.066);
    emit('oval',p.shirt,neck.clone().add(V(0,-.051,-.005)),V(.103,.039,.112));
    const head=neck.clone().add(V(0,.036,.004)),headYaw=(listening?.13:speaking?.11:.055)*Math.sin(t*.62+p.phase);
    const headPitch=work?.18+.045*task:coil?.135:-(listening?.055:.024)*nod;
    const hq=rot(headPitch,headYaw).clone();
    const facial=(x:number,y:number,z:number)=>V(x,y,z).applyQuaternion(hq).add(head);
    emit('head',p.skin,head,V(.220,.232,.207),hq);
    for(const side of [-1,1]) {
      emit('oval',p.skin,facial(side*.102,.112,-.002),V(.018,.037,.021),hq);
      emit('oval',p.hair,facial(side*.041,.145,.091),V(.023,.005,.006),hq);
      emit('oval',0xb4a193,facial(side*.042,.132,.093),V(.016,.005,.006),hq);
      emit('oval',0x463a33,facial(side*.042,.132,.0975),V(.006,.005,.003),hq);
    }
    emit('oval',p.skin,facial(0,.116,.099),V(.012,.026,.014),hq);
    emit('oval',p.skin,facial(0,.099,.110),V(.018,.013,.016),hq);
    const lip=paint.setHex(p.skin).multiplyScalar(.54).getHex();
    emit('oval',lip,facial(0,.063,.100),V(.025,.004,.004),hq);
    emit('oval',p.hair,facial(0,.187,-.022),V(.112,.072,.105),hq);
    emit('oval',p.hair,facial(0,.133,-.068),V(.087,.066,.049),hq);
    if(p.style==='cap') {
      const cloth=work?0x794a34:0x536760;
      emit('oval',cloth,facial(0,.209,-.007),V(.118,.075,.125),hq);
      emit('oval',cloth,facial(0,.178,.103),V(.092,.011,.094),hq);
    } else if(p.style==='bun'||p.style==='ponytail'){
      const pony=p.style==='ponytail';
      emit('oval',p.hair,facial(0,pony?.112:.169,pony?-.103:-.113),V(.052,pony?.091:.053,.059),hq);
    }

    for(const side of [-1,1]){
      const shoulder=clavicle.clone().add(V(side*.201*w,-.04,0));
      const rhythm=Math.cos(stepAngle)*side*pace;
      let hand=shoulder.clone().add(V(side*.040,-.493,.065-.195*rhythm));
      if(work)hand=clavicle.clone().add(V(side*.087,-.295+(side>0?.025*task:0),.418+(side>0?.03*task:0)));
      if(coil)hand=clavicle.clone().add(V(side*(.126+.023*nod),-.258+side*.051*task,.289));
      if(speaking&&side>0)hand=shoulder.clone().add(V(.063,-.244+.11*nod,.276+.041*task));
      if(listening&&side<0)hand=shoulder.clone().add(V(-.041,-.282+.009*nod,.249));
      if(p.id==='service-writer'&&side<0)hand=clavicle.clone().add(V(-.111,-.278,.166));
      const elbow=bentJoint(shoulder,hand,.277,.269,V(side*.52,-.16,-1));
      const cuff=shoulder.clone().lerp(elbow,work||p.id==='morning-commuter'?.79:.59);
      emit('oval',p.shirt,shoulder.clone().add(V(0,-.018,0)),V(.070*w,.077,.076));
      link(shoulder,cuff,.085*w,.085,p.shirt);
      link(cuff,elbow,.057,.059,p.skin);link(elbow,hand,.055,.052,p.skin);
      emit('oval',p.skin,hand,V(.040,.054,.042));
      if(work&&side>0){
        const tip=hand.clone().add(V(-.025,.015,.104));
        link(hand,tip,.014,.011,0x859093);emit('loop',0x859093,tip,V(.024,.024,.023),rot(Math.PI/2));
      }
      if(coil&&side<0)for(let j=0;j<3;j++){
        emit('loop',0x99815b,hand.clone().add(V(0,-.124,j*.018)),V(.110,.154,.115),rot(.08,-.2));
      }
      if(listening&&side<0)emit('limb',0xd2c2a0,hand.clone().add(V(0,.035,.018)),V(.033,.117,.033));
      if(p.id==='service-writer'&&side<0){
        const board=hand.clone().add(V(-.038,.077,-.004));
        emit('block',0x6d5339,board,V(.172,.235,.016),rot(-.12,-.25,-.06));
        emit('block',0xd5cdb5,board.clone().add(V(-.002,-.005,.009)),V(.146,.195,.004),rot(-.12,-.25,-.06));
      }
    }
    if(p.id==='morning-commuter'){
      const top=clavicle.clone().add(V(.158,.009,0)),bottom=hip.clone().add(V(-.180,-.071,.127));
      const upper=hip.clone().add(V(.074,.378,.163+lean*.39));
      const mid=hip.clone().add(V(-.023,.244,.156+lean*.27));
      link(top.clone().add(V(-.012,0,.113)),upper,.018,.012,0x564a38);
      link(upper,mid,.018,.012,0x564a38);
      link(mid,bottom,.018,.012,0x564a38);
      emit('block',0x816e4f,bottom.clone().add(V(-.037,-.016,-.051)),V(.108,.229,.226),rot(-.12,0,-.085));
    }
  }
  function copyPoseToHistory() {
    for(const key of shapes){
      const mesh=batch[key],previous=history[key];
      previous.array.set(mesh.instanceMatrix.array.subarray(0,mesh.count*16));
      previous.clearUpdateRanges();previous.addUpdateRange(0,mesh.count*16);previous.needsUpdate=true;
    }
  }
  function update(time:number) {
    const moving=time!==lastTime;
    // Advance once after the final moving frame. Subsequent frozen frames share both poses.
    if(!first&&(moving||pendingHistory))copyPoseToHistory();
    pendingHistory=moving&&!first;
    if(!moving)return;
    lastTime=time;for(const key of shapes)used[key]=0;
    for(const p of people)pose(p,time);
    for(const key of shapes){
      const mesh=batch[key];mesh.count=used[key];mesh.instanceMatrix.needsUpdate=true;
      if(first&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
    if(first)copyPoseToHistory();
    first=false;
  }
  update(0);
  return {group,assets:[{id:'coastal-residents',kind:'pedestrians',source:'Original civilian figures, clothing, tools and gait in src/world/pedestrians.ts',license:'Project original',version:'1',seed:layout.seed,count:people.length}],
    update:env=>update(env.time),dispose:()=>{
      for(const shape of shapes){batch[shape].dispose();geometries[shape].dispose();}
      fabric.dispose();
    }};
}
