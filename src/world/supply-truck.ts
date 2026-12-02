import { CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, SphereGeometry, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import { batchStatic, box, quad, rod } from './geometry';

function fleetPanel(seed:number){
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=384;
  const ctx=canvas.getContext('2d')!,rng=seededRandom(seed),im=ctx.createImageData(768,384);
  for(let x=0;x<768;x++){
    const bleed=.17+.12*Math.sin(x*.047)+.1*rng();
    for(let y=0;y<384;y++){
      const roadFilm=Math.exp(-(383-y)/(16+bleed*54));
      const n=(rng()-.5)*9+4*Math.cos(x*.064)*roadFilm;
      const i=(y*768+x)*4;
      im.data.set([216-roadFilm*65+n,215-roadFilm*64+n,191-roadFilm*62+n,255],i);
    }
  }
  ctx.putImageData(im,0,0);
  ctx.fillStyle='#5c756c';ctx.fillRect(0,231,768,14);ctx.fillStyle='#b29b6a';ctx.fillRect(0,248,768,5);
  ctx.textAlign='center';ctx.fillStyle='#45635e';ctx.font='600 68px Georgia';ctx.fillText('TIDEHOUSE',384,156);
  ctx.font='600 23px sans-serif';ctx.fillText('M A R I N E   S U P P L Y',384,194);
  for(let j=0;j<750;j++){ctx.fillStyle='rgba(229,223,202,.25)';ctx.fillRect(rng()*768,rng()*384,.7+rng()*2,1+rng()*3);}
  const t=new CanvasTexture(canvas);t.colorSpace=SRGBColorSpace;t.anisotropy=8;return t;
}

export function createSupplyTruck(seed:number,occlusion?:MeshBasicMaterial) {
  const group=new Group(),body=new Group();group.name='Tidehouse marine supply truck';group.userData.assetId='marina-supply-truck';
  const cab=new MeshPhysicalMaterial({color:0xaebfae,roughness:.43,metalness:.2,clearcoat:.55,clearcoatRoughness:.26});
  const alloy=new MeshStandardMaterial({color:0x90978c,roughness:.57,metalness:.70});
  const chassis=new MeshStandardMaterial({color:0x333835,roughness:.8});
  const tires=new MeshStandardMaterial({color:0x292b29,roughness:.93});
  const panel=new MeshStandardMaterial({color:0xc6c5b3,roughness:.84,metalness:.12});
  const lettered=new MeshStandardMaterial({map:fleetPanel(seed),roughness:.85});
  const glass=new MeshPhysicalMaterial({color:0xa8c1bf,transparent:true,opacity:.42,roughness:.13,side:DoubleSide,depthWrite:false});
  const lamp=new MeshStandardMaterial({color:0xd5d5c1,emissive:0xffe3ae,emissiveIntensity:0,roughness:.24});
  const brake=new MeshStandardMaterial({color:0x9a2922,emissive:0xe13120,emissiveIntensity:.15,roughness:.3});
  [cab,alloy,chassis,tires,panel,lettered,glass,lamp,brake].forEach((m,i)=>m.name=[
    'marine-truck-faded-enamel','marine-truck-zinc','marine-truck-chassis','marine-truck-tires','marine-truck-aluminium-body','marine-truck-livery','marine-truck-cab-glass','headlamp-cover','taillamp-red'][i]);
  box(body,[.91,.22,5.02],[0,.51,-.05],chassis);
  box(body,[2.15,.21,3.62],[0,.89,-.99],chassis);
  // The box length and rear overhang fit the same turning bulbs as the other traffic.
  box(body,[2.13,1.91,3.56],[0,1.96,-1],panel);
  // Powder-coated doors take road spray below the latches. Their darker finish also
  // gives approaching headlights relief against the unpainted aluminium hardware.
  const doorMat=new MeshStandardMaterial({color:0x8e9386,roughness:.92,metalness:.11});
  doorMat.name='fleet-aged-rear-doors';
  for(const side of [-1,1])box(body,[1.045,1.81,.065],[side*.526,1.96,-2.785],doorMat,.014);
  box(body,[2.19,.092,3.65],[0,2.94,-1],alloy,.026);
  for(const side of [-1,1]){
    const xx=side*1.07;
    const front=.77,back=-2.77;
    const vertices:[number,number,number][] = side===1?
      [[xx,1.03,front],[xx,1.03,back],[xx,2.90,back],[xx,2.90,front]]:
      [[xx,1.03,back],[xx,1.03,front],[xx,2.90,front],[xx,2.90,back]];
    quad(body,vertices,lettered);
    for(const z of [front,.14,-.51,-1.17,-1.84,-2.48,back]){
      box(body,[.029,1.92,.028],[side*1.084,1.96,z],alloy);
    }
    box(body,[.065,.08,3.66],[side*1.065,1.02,-1],alloy);
    // Sloped windscreen and real side windows with dark seat, wheel and dash behind them.
    box(body,[.11,.56,1.28],[side*.94,1.18,1.62],cab,.035);
    quad(body,[[side*.987,1.47,.99],[side*.987,1.47,2.39],[side*.875,2.19,2.08],[side*.875,2.19,.99]],glass);
    rod(body,new Vector3(side*.98,1.42,2.39),new Vector3(side*.87,2.21,2.08),.046,cab,.045);
    rod(body,new Vector3(side*.97,1.41,.99),new Vector3(side*.87,2.23,.99),.053,cab,.05);
    box(body,[.07,.11,.47],[side*.98,.60,1.19],chassis,.017);
    box(body,[.18,.065,.59],[side*1.03,.60,1.1],alloy,.015);
    box(body,[.03,.05,.16],[side*1.002,1.43,1.17],chassis,.008);
    rod(body,new Vector3(side*.98,1.47,2.03),new Vector3(side*1.19,1.72,2.02),.021,chassis);
    box(body,[.16,.27,.11],[side*1.18,1.81,1.99],chassis,.033);
    box(body,[.15,.23,.012],[side*1.18,1.81,1.927],alloy,.024);
    box(body,[.48,.55,.32],[side*.47,1.15,1.31],chassis,.05);
    box(body,[.49,.69,.12],[side*.47,1.53,1.09],chassis,.05);
    box(body,[.35,.19,.045],[side*.73,1.067,2.868],lamp,.012);
    box(body,[.21,.13,.042],[side*.77,.78,-2.846],brake,.012);
    box(body,[.06,1.6,.045],[side*.69,1.96,-2.850],alloy,.01);
    box(body,[.24,.042,.052],[side*.57,1.34,-2.874],chassis,.01);
  }
  // A working driver at the wheel reads through the side glazing when the truck passes.
  const skin=new MeshStandardMaterial({color:0xa77d5a,roughness:.78});skin.name='fleet-driver-skin';
  const shirt=new MeshStandardMaterial({color:0x586456,roughness:.96});shirt.name='fleet-driver-overall';
  const torso=box(body,[.41,.45,.22],[-.47,1.51,1.37],shirt,.072);
  torso.rotation.x=-.11;
  const head=new Mesh(new SphereGeometry(1,16,12),skin);
  head.scale.set(.097,.133,.11);head.position.set(-.47,1.87,1.39);
  head.castShadow=head.receiveShadow=true;body.add(head);
  const cap=new Mesh(new SphereGeometry(1,16,7,0,Math.PI*2,0,Math.PI*.53),shirt);
  cap.scale.set(.10,.085,.115);cap.position.set(-.47,1.92,1.38);body.add(cap);
  box(body,[.16,.015,.10],[-.47,1.92,1.49],shirt,.008);
  const steering=new Mesh(new CylinderGeometry(.185,.185,.035,20),chassis);
  steering.rotation.x=Math.PI*.38;steering.position.set(-.47,1.52,1.86);body.add(steering);
  for(const s of [-1,1]){
    rod(body,new Vector3(-.47+s*.17,1.67,1.38),new Vector3(-.47+s*.21,1.49,1.57),.054,shirt,.048,9);
    rod(body,new Vector3(-.47+s*.21,1.49,1.57),new Vector3(-.47+s*.15,1.58,1.83),.041,skin,.032,9);
  }
  box(body,[1.78,.12,1.19],[0,2.24,1.56],cab,.05);
  box(body,[1.82,1.0,.12],[0,1.66,.94],cab,.026);
  quad(body,[[-.98,1.47,2.39],[.98,1.47,2.39],[.87,2.19,2.08],[-.87,2.19,2.08]],glass);
  box(body,[1.88,.17,.49],[0,1.47,2.54],cab,.038);
  box(body,[1.88,.47,.50],[0,1.16,2.59],cab,.06);
  box(body,[1.12,.24,.052],[0,1.14,2.854],chassis,.006);
  for(let j=0;j<4;j++)box(body,[1.10,.015,.03],[0,1.06+j*.047,2.891],alloy);
  const reflector=new MeshStandardMaterial({color:0xb7b7a3,roughness:.31,metalness:.17});
  reflector.name='fleet-reflective-tape';
  const redTape=new MeshStandardMaterial({color:0xae3027,roughness:.34,metalness:.12});redTape.name='fleet-red-reflector';
  for(let i=0;i<10;i++)box(body,[.192,.046,.014],[-.94+i*.207,1.005,-2.843],i%2===0?reflector:redTape);
  box(body,[2.03,.19,.19],[0,.79,2.85],chassis,.036);
  box(body,[2.13,.13,.18],[0,.69,-2.87],alloy,.022);
  box(body,[1.92,.11,.36],[0,.58,-2.77],chassis);
  box(body,[1.68,.15,.31],[0,1.44,2.11],chassis,.027);
  box(body,[.024,1.84,.04],[0,1.97,-2.832],chassis);
  for(const s of [-1,1])for(const y of [1.31,2.57])box(body,[.24,.07,.05],[s*.96,y,-2.864],alloy);
  // Hidden frame rails and mudguards do not need complete high-detail wheels on the inboard face.
  const radius=.366, wheels:Group[]=[];
  for(const x of [-.88,.88])for(const z of [-1.83,1.71]){
    const raw=new Group();raw.name='fleet-wheel';
    const tire=new Mesh(new CylinderGeometry(radius,radius,.22,32),tires);tire.rotation.z=Math.PI/2;raw.add(tire);
    const s=Math.sign(x);
    const rim=new Mesh(new CylinderGeometry(.222,.222,.038,24),alloy);rim.position.x=s*.117;rim.rotation.z=Math.PI/2;raw.add(rim);
    const hub=new Mesh(new CylinderGeometry(.085,.09,.043,12),chassis);hub.position.x=s*.139;hub.rotation.z=Math.PI/2;raw.add(hub);
    for(let j=0;j<6;j++){const a=j*Math.PI/3;rod(raw,new Vector3(s*.13,Math.sin(a)*.115,Math.cos(a)*.115),new Vector3(s*.153,Math.sin(a)*.115,Math.cos(a)*.115),.019,chassis,.019,6);}
    raw.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true;});
    const wheel=batchStatic(raw);wheel.rotation.order='YXZ';wheel.position.set(x,radius,z);group.add(wheel);wheels.push(wheel);
    box(body,[.29,.25,.05],[x,.48,z-.42],tires);
  }
  group.add(batchStatic(body));
  if(occlusion){
    const contact=new Mesh(new PlaneGeometry(2.72,6.60),occlusion);
    contact.position.set(0,.013,-.06);contact.rotation.x=-Math.PI/2;group.add(contact);
  }
  return {group,wheels,brake,steering:null,wheelRadius:radius,wheelbase:3.54,beamMount:[0,1.06,2.92] as [number,number,number]};
}
