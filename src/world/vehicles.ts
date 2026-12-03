import { batchVehicleCasters } from '../renderer/vehicle-shadows';
import { BufferGeometry, CanvasTexture, Color, CylinderGeometry, DataTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, Shape, SphereGeometry, SpotLight, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import type { EnvironmentState, WorldLayout, WorldSystem } from '../core/types';
import { box, rod, quad, batchStatic } from './geometry';
import { configurePracticalLight, markCabinSurfaces } from './practical-light';
import { createSupplyTruck } from './supply-truck';
import type { CityFleet } from './city-fleet';
import { addCityOccupant } from './city-occupant';
import { createWorkPickup } from './work-pickup';
import { dressDriver } from './driver';
import { addWorkShirt } from './work-shirt';
import { fitDriverArms } from './driver-arms';
import { createTrafficRoute, CRUISE_SPEED, streetTraffic } from './traffic-route';
import { smoothstep } from '../core/random';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { instantiateVehicleAsset, vehicleAssetStatus, type ImportedVehicle } from './vehicle-asset';
import { createCoupeSpeedometer } from './coupe-speedometer';

export interface VehiclePose { position: Vector3; heading: number }
export interface VehicleSystem extends WorldSystem {
  inspectFleetDetail: CityFleet['inspectDetail'];
  hero: Object3D;
  getHeroPose(time: number): VehiclePose & { speed: number };
  getCabinPose(time: number): { position: Vector3; target: Vector3 };
  getChasePose(time: number): { position: Vector3; target: Vector3; fov: number };
}
interface Car { speedometer?:NonNullable<ReturnType<typeof createCoupeSpeedometer>>; gaze?:Group; updateDriverArms?:(time:number)=>void; group: Group; wheels: Group[]; brake?: MeshStandardMaterial; steering: Group | null; advanceWheels?: (distance:number, curvature:number)=>void; setBrakeIntensity?: (intensity:number,running:number,headlamps:boolean)=>void; imported?: ImportedVehicle; wheelRadius?:number; wheelbase?:number; dimensions?:readonly number[]; beamMount?:[number,number,number]; }
const AXLE_DISTANCE = 2.86;
const TIRE_RADIUS = .344;

function plateTexture(text: string): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d')!; x.fillStyle='#e4e3d0';x.fillRect(0,0,512,256);
  x.fillStyle='#617668';x.textAlign='center';x.font='500 36px Arial';x.fillText('PALMETTO COAST',256,47);
  x.fillStyle='#353d40';x.font='600 88px monospace';x.fillText(text,256,155);
  x.font='24px Arial';x.fillText('COASTAL PRESERVE',256,210);
  const t=new CanvasTexture(c);t.colorSpace=SRGBColorSpace;return t;
}
function instrumentTexture(): CanvasTexture {
  const c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d')!;
  x.fillStyle='#101816';x.fillRect(0,0,1024,512);
  for(const center of[300,724]){
    x.strokeStyle='#b8c2b4';x.lineWidth=5;x.beginPath();x.arc(center,265,185,0,Math.PI*2);x.stroke();
    x.font='28px monospace';x.fillStyle='#a5b7a7';x.textAlign='center';
    for(let i=0;i<13;i++){const a=(-225+i*22.5)*Math.PI/180;x.beginPath();x.moveTo(center+Math.cos(a)*158,265+Math.sin(a)*158);x.lineTo(center+Math.cos(a)*175,265+Math.sin(a)*175);x.stroke();if(i%2===0)x.fillText(String(i*10),center+Math.cos(a)*128,275+Math.sin(a)*128);}
    x.strokeStyle='#d8a477';x.lineWidth=7;x.beginPath();x.moveTo(center,265);x.lineTo(center-120,165);x.stroke();
  }
  x.font='34px monospace';x.fillStyle='#afc0ab';x.fillText('BIOTA',512,468);
  const t=new CanvasTexture(c);t.colorSpace=SRGBColorSpace;return t;
}

function conceptSidewall(): DataTexture {
  // Original smooth moulding rings. No source sidewall artwork or trademark pixels are used.
  const width=512,data=new Uint8Array(width*width*4);
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    const u=(x+.5)/width-.5,v=(y+.5)/width-.5,r=Math.hypot(u,v);
    let derivative=0;
    for(const [centre,breadth,height]of[[.267,.002,.00035],[.279,.002,.00025],[.444,.002,.0004],[.463,.003,.0003]]){
      const d=r-centre;derivative+=height*Math.exp(-((d/breadth)**2))*(-2*d/(breadth*breadth));
    }
    const normal=new Vector3(-derivative*u/Math.max(r,.0001),-derivative*v/Math.max(r,.0001),1).normalize(),i=(y*width+x)*4;
    data[i]=Math.round((normal.x*.5+.5)*255);data[i+1]=Math.round((normal.y*.5+.5)*255);data[i+2]=Math.round((normal.z*.5+.5)*255);data[i+3]=255;
  }
  const texture=new DataTexture(data,width,width);texture.flipY=false;texture.generateMipmaps=true;texture.minFilter=LinearMipmapLinearFilter;texture.magFilter=LinearFilter;texture.needsUpdate=true;texture.name='BIOTA-original-unbranded-sidewall-normal';return texture;
}

function createConceptCar(): Car | null {
  const imported=instantiateVehicleAsset();if(!imported)return null;
  const {group}=imported,sidewall=conceptSidewall();
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
  const context=canvas.getContext('2d')!;context.fillStyle='#dddcc8';context.fillRect(0,0,512,128);
  context.fillStyle='#40564f';context.textAlign='center';context.font='500 20px Arial';context.fillText('PALMETTO COAST',256,28);
  context.font='600 67px monospace';context.fillText('BT 017',256,96);
  const plate=new CanvasTexture(canvas);plate.colorSpace=SRGBColorSpace;plate.flipY=false;plate.name='BIOTA-original-concept-registration';
  let speedometer: Car['speedometer'];
  group.traverse(object=>{
    if(!(object instanceof Mesh))return;
    const materials=Array.isArray(object.material)?object.material:[object.material];
    for(const material of materials){
      if(!(material instanceof MeshStandardMaterial))continue;
      if(material.name==='carconcept-License'){material.map=plate;material.color.set(0xffffff);}
      if(material.name==='carconcept-Dashboard'&&material.emissiveMap&&!speedometer){
        speedometer=createCoupeSpeedometer(material.emissiveMap)??undefined;
        if(speedometer)material.emissiveMap=speedometer.texture;
      }
      if(material.name==='carconcept-Tireside'){material.normalMap=sidewall;material.normalScale.set(.7,.7);}
      if(material.name==='carconcept-Paint 1 Carmine'){material.color.set(0x4d7774);material.metalness=.65;material.roughness=.27;}
      if(material.name==='carconcept-Interior 3 Carmine'){material.color.set(0x6c5e4f);material.roughness=.76;}
    }
  });
  // Fit the clothed driver to the central seat with both hands on the rim.
  const driver=new Group();driver.name='original-driver-mannequin';driver.userData.assetId='driver-mannequin';group.add(driver);
  const resin=new MeshStandardMaterial({color:0xb78f80,roughness:.75});resin.name='driver-skin';
  const shirt=new MeshStandardMaterial({color:0x536761,roughness:.96});shirt.name='driver-cotton-shirt';
  const fabric=new MeshStandardMaterial({color:0x343e3b,roughness:.94});fabric.name='driver-trouser-fabric';
  addWorkShirt(driver,shirt);
  const head=dressDriver(driver,resin);
  const neck=head.position.clone();driver.remove(head);head.position.set(0,0,0);
  const gaze=batchStatic(head);gaze.position.copy(neck);gaze.name='driver-gaze';gaze.userData.assetId='lee-perry-smith-head';group.add(gaze);
  for(const side of[-1,1]){
    rod(driver,new Vector3(side*.105,.495,.51),new Vector3(side*.16,.37,.94),.087,fabric,.073,18);
    rod(driver,new Vector3(side*.16,.37,.94),new Vector3(side*.12,.18,1.25),.067,fabric,.043,18);
  }
  // The torso and legs share material batches. Head and articulated arms have independent poses.
  const clothedDriver=batchStatic(driver);
  clothedDriver.userData.assetId=driver.userData.assetId;
  group.remove(driver);group.add(clothedDriver);
  const updateDriverArms=fitDriverArms(group,imported.steering,shirt,resin);
  return{group,gaze,speedometer,updateDriverArms,wheels:imported.wheels.map(w=>w.rolling),brake:imported.brake,steering:imported.steering,imported};
}

function sedanContactOcclusion() {
  // Separate near-contact occlusion remains visible when the car sits in open shade.
  const width=144,height=256;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(width,height);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=(i/(width-1)-.5)*2.72, z=(j/(height-1)-.5)*5.32;
    const chassis=Math.exp(-((x/.85)**4+(z/1.95)**4));
    const contact=Math.exp(-(((Math.abs(x)-.86)/.17)**2+((Math.abs(z)-1.43)/.24)**2));
    pixels.data.set([0,0,0,Math.round(255*(.24*chassis+.36*contact))],4*(j*width+i));
  }
  ctx.putImageData(pixels,0,0);
  const material=new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,depthWrite:false});
  material.name='sedan-contact-occlusion';
  return material;
}

function createSedan(color: number, plate: string, cabin = false, occlusion?:MeshBasicMaterial): Car {
  const car = new Group(); car.name=`original-sedan-${plate}`;car.userData.assetId='biota-original-sedan';
  const body = new Group(); body.name='sedan-shell';
  const paint = new MeshPhysicalMaterial({color,metalness:.21,roughness:.36,clearcoat:.78,clearcoatRoughness:.19});paint.name='layered-car-paint';
  const black = new MeshStandardMaterial({color:0x171e1c,roughness:.86});black.name='car-rubber-vinyl';
  const chrome = new MeshStandardMaterial({color:0xb7beb5,metalness:.9,roughness:.24});chrome.name='automotive-brushed-alloy';
  const glass = new MeshPhysicalMaterial({color:0xb2ceca,metalness:.04,roughness:.10,transparent:true,opacity:.32,side:DoubleSide});glass.name='car-glass';
  const lamp = new MeshPhysicalMaterial({color:0xe0dfc8,metalness:.18,roughness:.17,clearcoat:1});lamp.name='headlamp-cover';
  const brake = new MeshStandardMaterial({color:0x9a211b,emissive:0xc32212,emissiveIntensity:.13,roughness:.28});brake.name='taillamp-red';
  const leather = new MeshStandardMaterial({color:0x6e5944,roughness:.9});leather.name='cabin-woven-upholstery';
  const dashMat = new MeshStandardMaterial({color:0x3b3e33,roughness:.86});dashMat.name='cabin-dash-vinyl';
  const panelGap = new MeshStandardMaterial({color:0x34413b,roughness:.77});panelGap.name='body-panel-gaps';

  // The side shell is cut around both wheel arches, so wheels do not pass through a box.
  const side = new Shape();
  side.moveTo(-2.35,.41);side.lineTo(-2.35,.83);side.quadraticCurveTo(-2.31,1.01,-2.15,1.04);side.lineTo(-1.46,1.095);side.lineTo(.88,1.105);side.lineTo(1.83,1.045);side.quadraticCurveTo(2.34,1.005,2.35,.79);side.lineTo(2.35,.41);side.lineTo(1.84,.41);side.absarc(1.43,.36,.414,.12,Math.PI-.12,false);side.lineTo(-1.02,.41);side.absarc(-1.43,.36,.414,.12,Math.PI-.12,false);side.lineTo(-2.35,.41);
  const sideGeometry=new ExtrudeGeometry(side,{depth:.095,bevelEnabled:true,bevelThickness:.022,bevelSize:.018,bevelSegments:2,steps:1,curveSegments:16});
  const flank=(y:number,z:number)=>.85+.09*smoothstep(.40,.74,y)-.08*smoothstep(.82,1.105,y)-.08*smoothstep(1.84,2.36,Math.abs(z));
  const flankX=(s:number,y:number,z:number,offset=.004)=>s*(flank(y,z)+offset);
  for(const x of[-.82,.915]){
    const geometry=new TessellateModifier(.23,6).modify(sideGeometry.clone());geometry.rotateY(-Math.PI/2);geometry.translate(x,0,0);
    const p=geometry.getAttribute('position'),n=geometry.getAttribute('normal');
    for(let i=0;i<p.count;i++){
      const px=p.getX(i),y=p.getY(i),z=p.getZ(i),sign=Math.sign(px),outer=flank(y,z);
      p.setX(i,sign*(Math.abs(px)-.937+outer));
      if(Math.abs(n.getX(i))>.7){
        const orientation=n.getX(i)*sign>0?1:-1;
        const dy=(flank(y+.001,z)-flank(y-.001,z))/.002,dz=(flank(y,z+.001)-flank(y,z-.001))/.002;
        const normal=new Vector3(sign*orientation,-dy*orientation,-dz*orientation).normalize();n.setXYZ(i,normal.x,normal.y,normal.z);
      }
    }
    const s=new Mesh(geometry,paint);s.castShadow=s.receiveShadow=true;body.add(s);
  }
  sideGeometry.dispose();
  // Underbody, hood and trunk have rounded edges and controlled panel gaps.
  box(body,[1.68,.15,3.95],[0,.39,0],black,.06);
  const hood=box(body,[1.70,.105,1.18],[0,1.035,1.62],paint,.045);hood.rotation.x=.045;
  const trunk=box(body,[1.72,.10,.78],[0,1.035,-1.91],paint,.045);
  for(const panel of[hood,trunk]){
    const p=panel.geometry.getAttribute('position');for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),worldZ=z+panel.position.z;p.setX(i,x*(1-.10*smoothstep(1.8,2.4,Math.abs(worldZ))));
      if(p.getY(i)>0)p.setY(i,p.getY(i)+.018*Math.max(0,1-(x/.86)**2));
    }panel.geometry.computeVertexNormals();
  }
  box(body,[1.66,.35,.16],[0,.765,2.28],paint,.075);
  box(body,[1.70,.43,.16],[0,.78,-2.28],paint,.075);
  box(body,[1.82,.115,.13],[0,.49,2.35],black,.035);
  box(body,[1.83,.115,.13],[0,.47,-2.35],black,.035);
  box(body,[1.42,.035,.035],[0,.62,2.375],chrome,.01);
  box(body,[1.42,.03,.035],[0,.63,-2.377],chrome,.01);
  // Cabin glass forms four sloped windows; pillars and roof have real thickness.
  const roofPanel=box(body,[1.45,.105,1.45],[0,1.488,-.25],paint,.09);
  const roofPositions=roofPanel.geometry.getAttribute('position');
  for(let i=0;i<roofPositions.count;i++){const x=roofPositions.getX(i),z=roofPositions.getZ(i);if(roofPositions.getY(i)>0)roofPositions.setY(i,roofPositions.getY(i)+.035*Math.max(0,1-(x/.725)**2)*Math.max(0,1-(z/.725)**2));}roofPanel.geometry.computeVertexNormals();
  box(body,[1.33,.045,1.36],[0,1.422,-.25],dashMat,.025);
  function curvedGlass(front:boolean){
    const positions:number[]=[],uvs:number[]=[],indices:number[]=[];const nx=16,ny=6;
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx*2-1,v=j/ny,w=.79*(1-v)+.685*v;
      const z=(front?1.06:-1.52)*(1-v)+(front?.475:-.96)*v+(front?1:-1)*.027*(1-u*u)*Math.sin(Math.PI*v);
      positions.push(u*w,1.11+(1.447-1.11)*v,z);uvs.push(i/nx,v);
      if(i<nx&&j<ny){const k=j*(nx+1)+i;if(front)indices.push(k,k+1,k+nx+2,k,k+nx+2,k+nx+1);else indices.push(k,k+nx+2,k+1,k,k+nx+1,k+nx+2);}
    }
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('uv',new Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();const m=new Mesh(g,glass);m.castShadow=m.receiveShadow=true;body.add(m);
  }
  curvedGlass(true);curvedGlass(false);
  for(const s of[-1,1]){
    quad(body,[[s*.81,1.11,1.02],[s*.81,1.11,-.12],[s*.69,1.445,-.12],[s*.69,1.445,.45]],glass);
    quad(body,[[s*.81,1.11,-.18],[s*.81,1.11,-1.49],[s*.69,1.445,-.94],[s*.69,1.445,-.18]],glass);
    rod(body,new Vector3(s*.81,1.09,1.07),new Vector3(s*.69,1.48,.46),.043,paint,.04,8);
    rod(body,new Vector3(s*.81,1.09,-1.52),new Vector3(s*.69,1.48,-.95),.045,paint,.043,8);
    rod(body,new Vector3(s*.81,1.09,-.15),new Vector3(s*.69,1.48,-.15),.035,black,.035,8);
    rod(body,new Vector3(s*.87,1.096,-1.5),new Vector3(s*.87,1.096,1.08),.018,chrome,.018,6);
    // Door edges, sills and handles are subtle and at true millimetre scale.
    for(const z of[-.18,.91])for(let y=.56;y<1.09;y+=.09)rod(body,new Vector3(flankX(s,y,z),y,z),new Vector3(flankX(s,y+.09,z),y+.09,z),.0033,panelGap,.0033,4);
    rod(body,new Vector3(flankX(s,.54,-1.05),.54,-1.05),new Vector3(flankX(s,.54,.92),.54,.92),.003,panelGap,.003,4);
    box(body,[.035,.037,.18],[flankX(s,.99,.01,.017),.99,.01],chrome,.013);
    box(body,[.035,.037,.18],[flankX(s,.99,-.98,.017),.99,-.98],chrome,.013);
    box(body,[.09,.065,3.13],[s*.875,.49,0],black,.024);
    quad(body,[[s*.81,1.105,-1.5],[s*.81,1.105,1.06],[s*.86,1.105,1.06],[s*.86,1.105,-1.5]],paint);
    const mirror=box(body,[.25,.13,.25],[s*1.045,1.18,.83],paint,.055);mirror.rotation.y=s*.20;
    box(body,[.20,.105,.018],[s*1.048,1.18,.698],chrome,.025);
    rod(body,new Vector3(s*.83,1.10,.83),new Vector3(s*.98,1.17,.83),.025,black,.025,8);
    // Recessed liners hide the sunlit gap between tire, fender, and chassis.
    for (const axle of [-1.43,1.43]) {
      for(let i=0;i<16;i++) {
        const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
        const liner=(x:number,t:number):[number,number,number]=>[s*x,.36+.416*Math.sin(t),axle+.416*Math.cos(t)];
        const verts=[liner(.65,a),liner(.926,a),liner(.926,b),liner(.65,b)];
        if(s===1)verts.reverse();
        quad(body,verts,black);
      }
    }
    // Thin raised wheel-arch beading follows the arch instead of covering its opening.
    for(const z of[-1.43,1.43])for(let i=0;i<24;i++){
      const a=i/24*Math.PI,b=(i+1)/24*Math.PI;
      const ya=.36+Math.sin(a)*.427,za=z+Math.cos(a)*.427,yb=.36+Math.sin(b)*.427,zb=z+Math.cos(b)*.427;
      rod(body,new Vector3(flankX(s,ya,za,.008),ya,za),new Vector3(flankX(s,yb,zb,.008),yb,zb),.008,black,.008,4);
    }
  }
  // Lamps, radiator slats, plate recess and exhaust provide scale at eye level.
  for(const s of[-1,1]){
    box(body,[.43,.17,.04],[s*.60,.87,2.345],black,.04);
    box(body,[.40,.145,.045],[s*.60,.87,2.357],lamp,.035);
    box(body,[.49,.135,.04],[s*.585,.88,-2.348],black,.035);
    box(body,[.455,.105,.045],[s*.585,.88,-2.358],brake,.03);
    box(body,[.45,.012,.012],[s*.585,.875,-2.385],chrome,.004);
    for(let i=0;i<4;i++)box(body,[.002,.13,.012],[s*.61-.16+i*.105,.87,2.373],chrome);
    box(body,[.13,.08,.018],[s*.826,.65,2.35],brake,.015);
  }
  box(body,[.63,.20,.025],[0,.855,2.38],black,.018);
  for(let i=0;i<5;i++)box(body,[.59,.012,.018],[0,.79+i*.032,2.399],chrome);
  const plateMat=new MeshStandardMaterial({map:plateTexture(plate),roughness:.64});plateMat.name='original-licence-plate';
  box(body,[.45,.22,.018],[0,.70,-2.373],plateMat,.015);
  box(body,[.45,.22,.018],[0,.65,2.376],plateMat,.015);
  const pipe=new Mesh(new CylinderGeometry(.042,.042,.18,12),chrome);pipe.rotation.x=Math.PI/2;pipe.position.set(-.59,.33,-2.32);body.add(pipe);

  // Upholstery, seat stitching, dashboard, controls and steering wheel remain visible through glass.
  for(const x of[-.43,.43]){
    box(body,[.56,.15,.60],[x,.64,-.12],leather,.07);
    const back=box(body,[.56,.69,.15],[x,.94,-.43],leather,.075);back.rotation.x=-.13;
    box(body,[.36,.19,.13],[x,1.29,-.48],leather,.05);
    for(const sx of[-.19,.19])rod(body,new Vector3(x+sx,.72,-.33),new Vector3(x+sx,1.18,-.42),.0035,chrome,.0035,4);
  }
  box(body,[1.34,.2,.50],[0,.65,-1.02],leather,.06);
  box(body,[1.34,.47,.15],[0,.93,-1.3],leather,.055);
  box(body,[1.59,.18,.43],[0,1.03,.78],dashMat,.07);
  box(body,[1.50,.26,.18],[0,.87,.75],dashMat,.04);
  box(body,[.28,.34,.67],[0,.66,.12],dashMat,.025);
  rod(body,new Vector3(0,.79,.32),new Vector3(0,.96,.24),.021,chrome);
  const knob=new Mesh(new SphereGeometry(.042,12,8),black);knob.position.set(0,.97,.24);body.add(knob);
  if(cabin){
    const instruments=new MeshStandardMaterial({map:instrumentTexture(),roughness:.40,emissive:0x6a8b72,emissiveIntensity:.10});instruments.name='original-dashboard-instruments';
    const dashboard=box(body,[.53,.23,.018],[-.43,1.054,.575],instruments,.015);dashboard.rotation.x=-.13;
    for(const x of[-.74,.23,.62]){
      box(body,[.20,.09,.025],[x,1.01,.553],black,.01);
      for(let j=0;j<5;j++)box(body,[.17,.006,.011],[x,.98+j*.014,.536],chrome);
    }
    box(body,[.26,.13,.016],[0,.93,.573],black,.01);
    for(const x of[-.1,.1]){const dial=new Mesh(new CylinderGeometry(.021,.021,.02,12),chrome);dial.rotation.x=Math.PI/2;dial.position.set(x,.87,.556);body.add(dial);}
    // Rear-view mirror, interior door panels, pull handles, visors and fabric headliner.
    box(body,[.24,.10,.04],[0,1.33,.67],black,.025);box(body,[.21,.075,.008],[0,1.33,.642],chrome,.018);
    for(const s of[-1,1]){box(body,[.055,.35,.96],[s*.785,.84,.10],leather,.02);box(body,[.035,.042,.22],[s*.75,.99,.14],chrome,.01);box(body,[.55,.025,.19],[s*.39,1.41,.38],leather,.025);}
  }
  car.add(batchStatic(body));
  if(occlusion){
    const shadow=new Mesh(new PlaneGeometry(2.72,5.32),occlusion);
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.013;
    shadow.name='underbody-and-tire-contact';car.add(shadow);
  }

  const wheels:Group[]=[];
  for(const x of[-.86,.86])for(const z of[-1.43,1.43]){
    const wheelRaw=new Group();wheelRaw.name='wheel';
    const tire=new Mesh(new CylinderGeometry(TIRE_RADIUS,TIRE_RADIUS,.21,32),black);tire.rotation.z=Math.PI/2;tire.castShadow=tire.receiveShadow=true;wheelRaw.add(tire);
    for(const s of[-1,1]){
      const shoulder=new Mesh(new TorusGeometry(.267,.077,10,36),black);shoulder.rotation.y=Math.PI/2;shoulder.position.x=s*.058;shoulder.castShadow=shoulder.receiveShadow=true;wheelRaw.add(shoulder);
      if(s!==Math.sign(x))continue;
      const rim=new Mesh(new CylinderGeometry(.214,.214,.012,32),chrome);rim.rotation.z=Math.PI/2;rim.position.x=s*.111;rim.castShadow=true;wheelRaw.add(rim);
      const brakeDisc=new Mesh(new CylinderGeometry(.16,.16,.016,24),black);brakeDisc.rotation.z=Math.PI/2;brakeDisc.position.x=s*.12;wheelRaw.add(brakeDisc);
      for(let i=0;i<7;i++){const a=i*Math.PI*2/7;rod(wheelRaw,new Vector3(s*.135,Math.sin(a)*.05,Math.cos(a)*.05),new Vector3(s*.135,Math.sin(a+.08)*.19,Math.cos(a+.08)*.19),.025,chrome,.018,5);}
      const hub=new Mesh(new CylinderGeometry(.047,.047,.022,16),chrome);hub.rotation.z=Math.PI/2;hub.position.x=s*.145;wheelRaw.add(hub);
    }
    wheelRaw.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true;});
    const wheel=batchStatic(wheelRaw);wheel.rotation.order='YXZ';wheel.position.set(x,TIRE_RADIUS,z);wheels.push(wheel);car.add(wheel);
  }

  const steering=new Group();steering.position.set(-.43,1.035,.35);steering.rotation.x=-.35;car.add(steering);
  const wheelRing=new Mesh(new TorusGeometry(.177,.018,10,36),black);wheelRing.castShadow=true;steering.add(wheelRing);
  for(const a of[.1,Math.PI-.1,Math.PI*1.5])rod(steering,new Vector3(),new Vector3(Math.cos(a)*.165,Math.sin(a)*.165,0),.016,chrome,.012,6);
  box(steering,[.11,.07,.045],[0,0,0],dashMat,.025);
  const steeringParts=batchStatic(steering);
  // batchStatic bakes its source transform; convert back to this rotating hub's local space.
  steering.updateMatrix();
  const inverseSteering=steering.matrix.clone().invert();
  steeringParts.traverse(o=>{if(o instanceof Mesh)o.geometry.applyMatrix4(inverseSteering);});
  steering.clear();steering.add(steeringParts);
  // Purposefully simple unbranded articulated mannequin for contact/material tests, not a human-fidelity claim.
  if(cabin){
    const driver=new Group();driver.name='original-driver-mannequin';car.add(driver);
    const skin=new MeshStandardMaterial({color:0x9d866d,roughness:.64});skin.name='mannequin-matte-resin';
    const shirt=new MeshStandardMaterial({color:0x495b56,roughness:.98});shirt.name='driver-cotton-shirt';
    const torso=box(driver,[.39,.42,.20],[-.43,1.005,-.18],shirt,.085);torso.rotation.x=.10;
    const head=new Mesh(new SphereGeometry(1,20,16),skin);head.scale.set(.095,.12,.11);head.position.set(-.43,1.29,-.12);head.castShadow=true;driver.add(head);
    const neck=new Mesh(new CylinderGeometry(.045,.05,.07,12),skin);neck.position.set(-.43,1.18,-.14);driver.add(neck);
    for(const s of[-1,1]){
      const shoulder=new Vector3(-.43+s*.18,1.17,-.08),elbow=new Vector3(-.43+s*.23,.97,.12),hand=new Vector3(-.43+s*.15,1.11,.325);
      rod(driver,shoulder,elbow,.048,shirt,.046,10);rod(driver,elbow,hand,.035,skin,.028,10);
      const palm=new Mesh(new SphereGeometry(.04,12,10),skin);palm.scale.set(.65,1,1);palm.position.copy(hand);palm.castShadow=true;driver.add(palm);
      rod(driver,new Vector3(-.43+s*.12,.68,-.04),new Vector3(-.43+s*.12,.55,.47),.078,black,.07,10);
    }
  }
  return {group:car,wheels,brake,steering};
}

export function createVehicles(layout: WorldLayout, fleet?: CityFleet, viewer?:Vector3): VehicleSystem {
  const group=new Group();group.name='Coastal traffic and parked vehicles';
  const heroCar=createConceptCar()??createSedan(0x406b67,'BT 017',true);group.add(heroCar.group);
  const occlusion=sedanContactOcclusion();
  const heroContact=new Mesh(new PlaneGeometry(2.98,5.02),occlusion);
  heroContact.name='coupe-underbody-contact';heroContact.rotation.order='YXZ';heroContact.rotation.x=-Math.PI/2;
  group.add(heroContact);
  const route=createTrafficRoute(layout);
  const plateIds=['BF 291','MZ 678','PD 824','KV 340','GH 215','LA 604','SB 836','VH 493','CJ 158','NR 706'];
  const cityCar=(slot:number,model:string)=>{
    const car=fleet!.instantiate(slot,plateTexture(plateIds[slot]),model);
    const [width,,length]=car.dimensions;
    const contact=new Mesh(new PlaneGeometry(width*1.18,length*1.05),occlusion);
    contact.name='vehicle-underbody-contact';contact.rotation.x=-Math.PI/2;contact.position.y=.012;
    car.group.add(contact);
    return car;
  };
  const fallbackRun=(car:Car,z:number,at:number)=>{
    const phase=route.phaseAt(z,1)-at*CRUISE_SPEED;
    return {car,sample:(time:number)=>route.sample(time,CRUISE_SPEED,phase)};
  };
  const traffic=fleet?streetTraffic.map(driver=>({
    car:cityCar(driver.slot,driver.model),sample:route.driverAt(driver)
  })):[
    fallbackRun(createWorkPickup(layout.seed+661,false,occlusion),-23.2,42),
    fallbackRun(createSedan(0x547184,'LC 276',false,occlusion),14,42),
    fallbackRun(createSupplyTruck(layout.seed+659,occlusion),132,0),
  ];
  for(const {car} of traffic){
    if(fleet)addCityOccupant(car.group,car.group.userData.cityVehicleId);
    group.add(car.group);
  }

  const parkedModels=['city-01','city-02','city-04','city-03'];
  const parkedStalls=[[-64.30,-44.86,-1.55],[-64.25,-33.91,1.58],[-64.52,-22.82,1.60],[-64.17,1.08,-1.55]];
  for(const [i,[x,z,yaw]]of parkedStalls.entries()){
    const car=fleet?cityCar(i+3,parkedModels[i]):(i===1?createWorkPickup(layout.seed+667,true,occlusion):createSedan([0xa4a68e,0,0xb4aaa0,0x8e3d33][i],`PM ${201+i*19}`,false,occlusion));
    const parked=fleet?car.group:batchStatic(car.group);parked.name=car.group.name;
    parked.userData=car.group.userData;parked.position.set(x,2.6905,z);parked.rotation.y=yaw;group.add(parked);
  }
  // One global phase gives the t=42 comparison a central-road drive while all camera presets share motion.
  // The two lamps on each nose share one unshadowed low-beam light. Its
  // target belongs to the same steering frame, so illumination follows the car.
  const roadVehicles:Car[]=[heroCar,...traffic.map(v=>v.car)];
  const lamps=roadVehicles.map((car,i)=>{
    const mount=new Vector3(...(car.beamMount??[0,i===0?.59:.81,2.39] as const));
    const heads=new Map<MeshStandardMaterial,number>();
    car.group.traverse(o=>{
      if(!(o instanceof Mesh))return;
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!(m instanceof MeshStandardMaterial))continue;
        if(m.name==='headlamp-cover'){
          m.emissive.setHex(0xffe2ae);m.emissiveIntensity=0;
        }
        if(m.name==='headlamp-cover'||m.name==='carconcept-Headlight'||(m.emissiveMap&&/_m_veh_(light|bulb)$/i.test(m.name))){
          heads.set(m,m.emissiveIntensity);
        }
      }
    });
    const width=car.dimensions?.[0]??car.imported?.dimensions[0]??1.88;
    return {car,mount,halfSpacing:width*.35,heads,distance:0,index:i};
  });
  const beams=lamps.slice(0,4).map(()=>{
    const beam=new SpotLight(0xffe2ac,1450,62,.68,.28,2);
    beam.name='vehicle-low-beam';configurePracticalLight(beam,true);
    beam.visible=false;group.add(beam,beam.target);
    return beam;
  });
  const ranked=[...lamps];
  function aimLowBeams(){
    const eye=viewer??heroCar.group.position;
    for(const lamp of lamps)lamp.distance=eye.distanceToSquared(lamp.car.group.position);
    ranked.sort((a,b)=>a.distance-b.distance||a.index-b.index);
    for(const [i,beam] of beams.entries()){
      const {car,mount,halfSpacing,index}=ranked[i],body=car.group;
      beam.userData.beamHalfSpacing=halfSpacing;
      beam.position.copy(mount).applyQuaternion(body.quaternion).add(body.position);
      beam.target.position.set(0,mount.y,15.3).applyQuaternion(body.quaternion).add(body.position);
      beam.color.setHex(index===0?0xe3edff:0xffe2ac);
      // Integrated flux for the pair (lumens) divided by the beam profile's
      // effective solid angle (steradians) gives the peak candela.
      beam.intensity=(index===0?262:229)/.0187;
    }
  }
  markCabinSurfaces(group);
  batchVehicleCasters(group);
  let nightLights=false;
  const heroPhase=route.phaseAt(6,-1)-42*CRUISE_SPEED;
  const getHeroPose=(time:number)=>route.sample(time,7.3,heroPhase);
  const setCar=(car:Car,p:ReturnType<typeof route.sample>,runningLight:number,headlamps:boolean)=>{
    // d(speed)/dt for the braking section of the turnaround, from the route's
    // smoothstep speed profile. This is deterministic when the clock is scrubbed.
    const u=Math.max(0,Math.min(1,(Math.abs(p.position.z)-125)/23));
    const decel=7.3*.62*6*u*(1-u)/23*p.speed*Math.sign(p.position.z)*Math.cos(p.heading);
    const brakeIntensity=runningLight+smoothstep(.10,.65,decel)*1.5;
    if(car.brake)car.brake.emissiveIntensity=brakeIntensity;
    car.setBrakeIntensity?.(brakeIntensity,runningLight,headlamps);
    car.group.position.copy(p.position);car.group.rotation.y=p.heading;
    const steeringAngle=Math.atan((car.imported?.wheelbase??car.wheelbase??AXLE_DISTANCE)*p.curvature);
    if(car.advanceWheels){
      car.advanceWheels(p.distance,p.curvature);
    }else if(car.imported){
      for(const wheel of car.imported.wheels){
        wheel.rolling.rotation.x=p.distance/wheel.radius;
        wheel.steering.rotation.y=wheel.front?Math.atan(car.imported.wheelbase*p.curvature/(1-wheel.steering.position.x*p.curvature)):0;
      }
      car.imported.steering.quaternion.copy(car.imported.steeringRest).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-steeringAngle*7));
    }else{
      for(const w of car.wheels)w.rotation.x=p.distance/(car.wheelRadius??TIRE_RADIUS);
      for(const w of car.wheels)if(w.position.z>0)w.rotation.y=Math.atan((car.wheelbase??AXLE_DISTANCE)*p.curvature/(1-w.position.x*p.curvature));
      if(car.steering)car.steering.rotation.z=-steeringAngle*7;
    }
  };
  const update=(env:EnvironmentState)=>{
    const night=env.weather==='night';
    if(night!==nightLights){
      nightLights=night;
      for(const beam of beams)beam.visible=night;
      for(const {heads} of lamps)for(const [material,day] of heads)material.emissiveIntensity=night?5.4:day;
    }
    const runningLight=night?1.65:env.weather==='sunset'||env.weather==='wet'?.25:.09;
    const heroPose=getHeroPose(env.time);
    setCar(heroCar,heroPose,runningLight,night);
    heroCar.speedometer?.setSpeed(heroPose.speed);
    heroContact.position.copy(heroPose.position);heroContact.position.y+=.012;
    heroContact.rotation.y=heroPose.heading;
    heroCar.updateDriverArms?.(env.time);
    if(heroCar.gaze){
      const t=env.time;
      const glance=Math.max(0,Math.cos(t*.31+.55))**18;
      heroCar.gaze.rotation.y=Math.atan(heroPose.curvature*6)*.65+.15*glance+.017*Math.sin(.7*t);
      heroCar.gaze.rotation.x=.013*Math.sin(t*.64)-.016*glance;
    }
    for(const {car,sample} of traffic)setCar(car,sample(env.time),runningLight,night);
    if(viewer)fleet?.updateDetail(viewer);
    if(night)aimLowBeams();
  };
  const getCabinPose=(time:number)=>{
    const p=getHeroPose(time);
    const transform=(v:Vector3)=>v.applyAxisAngle(new Vector3(0,1,0),p.heading).add(p.position);
    return heroCar.imported
      ?{position:transform(new Vector3(-.52,1.02,.08)),target:transform(new Vector3(.10,.94,1.8))}
      :{position:transform(new Vector3(.42,1.32,-.22)),target:transform(new Vector3(-.15,1.16,2.1))};
  };
  const getChasePose=(time:number)=>{
    const rearPose=getHeroPose(time-.18),ahead=getHeroPose(time+.55);
    const position=new Vector3(.42,2.35,-6.0).applyAxisAngle(new Vector3(0,1,0),rearPose.heading).add(rearPose.position);
    const target=ahead.position.clone().add(new Vector3(0,1.02,0));
    return{position,target,fov:56};
  };
  update({time:0,delta:0,weather:'sunset',wind:1,wetness:0,sunDirection:new Vector3(0,1,0)});
  return{
    group,hero:heroCar.group,getHeroPose,getCabinPose,getChasePose,update,
    inspectFleetDetail:()=>fleet?.inspectDetail() ?? [],
    assets:[
      ...(heroCar.imported?[{id:'carconcept-ccby40',kind:'vehicle',source:'Eric Chadwick, ©2024 Darmstadt Graphics Group GmbH; original CC0 model by UnityFan. https://github.com/KhronosGroup/glTF-Sample-Assets/tree/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/CarConcept — unbranded subset, attribution and SHA-256 manifest in public/assets/vehicles/carconcept/',license:'CC-BY-4.0',version:'e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea-biota1',seed:layout.seed,dimensions:heroCar.imported.dimensions,count:1}]:[{id:'hero-load-failure',kind:'diagnostic',source:vehicleAssetStatus().error??'Licensed hero asset load failed',license:'Project original',version:'1',seed:0,count:1}]),
      ...(fleet?[...fleet.assetRecords,{id:'city-sample-traffic-drivers',kind:'character',source:'Fitted seats, hands, and clothing with the licensed driver head scan',license:'Project original and CC-BY-3.0',version:'2',seed:layout.seed,count:traffic.length}]:[
      {id:'marina-supply-truck',kind:'vehicle',source:'Original cab-over work truck, hardware and weathered livery in src/world/supply-truck.ts',license:'Project original',version:'1',seed:layout.seed+659,dimensions:[2.52,2.99,5.91] as [number,number,number],count:1},
      {id:'coastal-work-pickup',kind:'vehicle',source:'Original long-bed pickups, seeded paint wear, tied marina cargo and tools in src/world/work-pickup.ts',license:'Project original',version:'1',seed:layout.seed+661,count:2},
      {id:'biota-original-sedan',kind:'vehicle',source:'Original wheel-arch-cut shell, layered paint, glass, interior and rotating wheel geometry in src/world/vehicles.ts',license:'Project original',version:'1',seed:layout.seed,dimensions:[2.37,1.55,4.83] as [number,number,number],count:heroCar.imported?4:5}]),
      {id:'traffic-low-beams',kind:'lighting',source:'Original unshadowed road-projecting spotlights and emissive lenses in src/world/vehicles.ts',license:'Project original',version:'3',seed:layout.seed,count:beams.length},
      {id:'lee-perry-smith-head',kind:'character',source:'Infinite, 3D Head Scan by Lee Perry-Smith via three.js r181',license:'CC-BY-3.0',version:'r181',seed:0,count:1},
      ...(heroCar.imported?[{id:'makehuman-driver-grip',kind:'character',source:'MakeHuman community CC0 base mesh and system skin, fitted to the CarConcept rim',license:'CC0-1.0',version:'1',seed:0,count:2}]:[]),
      {id:'driver-mannequin',kind:'character-test',source:'Original fitted driver body, work shirt, cap and wheel-contact arm pose',license:'Project original',version:'1',seed:layout.seed,count:1},
      {id:'dashboard-plate-textures',kind:'texture',source:'Original procedural dashboard, plate and sidewall graphics in src/world/vehicles.ts',license:'Project original',version:'1',seed:0,count:9},
    ],
    dispose(){heroCar.speedometer?.texture.dispose();group.traverse(o=>{if(o instanceof Mesh)o.geometry.dispose();});},
  };
}
