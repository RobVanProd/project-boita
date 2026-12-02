import {
  BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry,
  Path, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three';
import { clamp, seededRandom, smoothstep } from '../core/random';
import { batchStatic, box, quad, rod } from './geometry';

const axle=[-1.57,1.58] as const;
const tireRadius=.357;
const V=(x:number,y:number,z:number)=>new Vector3(x,y,z);
type P=[number,number,number];
type Material=MeshStandardMaterial;
const STEEL=0x8d938c;

function paintFinish(seed:number,color:number,tailgate=false) {
  const c=document.createElement('canvas');c.width=768;c.height=192;
  const ctx=c.getContext('2d')!,rng=seededRandom(seed),pixels=ctx.createImageData(c.width,c.height);
  const rgb=[color>>16,(color>>8)&255,color&255];
  for(let x=0;x<c.width;x++){
    const height=.13+.07*Math.sin(x*.041)+.04*Math.sin(x*.142)+.038*rng();
    const drainage=Math.pow(rng(),10)*.07;
    for(let y=0;y<c.height;y++){
      const h=1-y/(c.height-1);
      const film=.52*Math.exp(-h/height)+drainage*(1-h)**2;
      const oxidation=2.6*Math.sin(x*.023)+1.6*Math.sin(x*.007+y*.017)+(rng()-.5)*9;
      const i=(y*c.width+x)*4;
      for(let k=0;k<3;k++)pixels.data[i+k]=rgb[k]+([95,82,63][k]-rgb[k])*film+oxidation;
      pixels.data[i+3]=255;
    }
  }
  ctx.putImageData(pixels,0,0);
  for(let j=0;j<350;j++){
    const x=rng()*c.width,y=c.height*(.62+.38*rng());
    ctx.fillStyle=rng()<.35?'rgba(101,69,45,.44)':'rgba(212,202,166,.39)';
    ctx.fillRect(x,y,.5+rng()*3,.5+rng()*1.2);
  }
  if(tailgate){
    // Pressed model lettering has a fine worn highlight above its shaded return.
    ctx.textAlign='center';ctx.font='600 27px sans-serif';
    ctx.save();ctx.translate(c.width,0);ctx.scale(-1,1);
    ctx.fillStyle='rgba(230,211,173,.64)';ctx.fillText('T  I  D  E  W  A  Y',384,98);
    ctx.fillStyle='rgba(75,65,48,.82)';ctx.fillText('T  I  D  E  W  A  Y',384,100);
    ctx.restore();
  }
  const tex=new CanvasTexture(c);tex.colorSpace=SRGBColorSpace;tex.anisotropy=4;
  return tex;
}

function registrationPlate(registration:string) {
  const c=document.createElement('canvas');c.width=384;c.height=162;const ctx=c.getContext('2d')!;
  ctx.fillStyle='#d1cbb3';ctx.fillRect(0,0,384,162);ctx.strokeStyle='#756853';ctx.lineWidth=3;ctx.strokeRect(5,5,374,152);
  ctx.textAlign='center';ctx.fillStyle='#5d7165';ctx.font='bold 17px sans-serif';ctx.fillText('PALMETTO COAST',192,28);
  ctx.fillStyle='#3e433c';ctx.font='bold 65px monospace';ctx.fillText(registration,192,104);
  ctx.font='bold 12px sans-serif';ctx.fillText('WORKING WATERFRONT',192,143);
  const t=new CanvasTexture(c);t.colorSpace=SRGBColorSpace;
  return t;
}

function sheet(parent:Group,material:Material,a:number,b:number,rows:number,columns:number,
  point:(u:number,v:number)=>P,uv:(u:number,v:number)=>[number,number],reverse=false) {
  const pos:number[]=[],tex:number[]=[],ix:number[]=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
    const u=i/columns,v=j/rows;
    pos.push(...point(a+(b-a)*u,v));tex.push(...uv(a+(b-a)*u,v));
    if(i<columns&&j<rows){
      const k=j*(columns+1)+i,n=k+columns+1;
      if(reverse)ix.push(k,k+1,n,k+1,n+1,n);else ix.push(k,n,k+1,k+1,n,n+1);
    }
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('uv',new Float32BufferAttribute(tex,2));
  g.setIndex(ix);g.computeVertexNormals();
  const m=new Mesh(g,material);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
}

function buildWheel(side:number,tires:Material,steel:Material,dark:Material) {
  const raw=new Group();
  const tire=new Mesh(new CylinderGeometry(tireRadius,tireRadius,.194,40),tires);tire.rotation.z=Math.PI/2;raw.add(tire);
  // Rounded sidewall shoulders surround a recessed, vented stamped steel centre.
  for(const s of [-1,1]){
    const lip=new Mesh(new TorusGeometry(.294,.062,8,40),tires);
    lip.rotation.y=Math.PI/2;lip.position.x=s*.059;raw.add(lip);
  }
  function disk(x:number,r:number,depth:number,mat:Material,segments:number){
    const m=new Mesh(new CylinderGeometry(r,r,depth,segments),mat);
    m.rotation.z=Math.PI/2;m.position.x=side*x;raw.add(m);
  }
  disk(.105,.211,.035,steel,32);disk(.129,.175,.014,dark,32);disk(.146,.121,.018,steel,28);disk(.165,.068,.032,steel,16);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3,y=Math.sin(a),z=Math.cos(a);
    rod(raw,V(side*.132,y*.092,z*.092),V(side*.151,y*.170,z*.170),.033,steel,.021,6);
    rod(raw,V(side*.164,y*.084,z*.084),V(side*.182,y*.084,z*.084),.013,dark,.013,6);
  }
  raw.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true;});
  const wheel=batchStatic(raw);wheel.name='pickup-wheel';wheel.rotation.order='YXZ';
  return wheel;
}

export function createWorkPickup(seed:number,parked=false,occlusion?:MeshBasicMaterial) {
  const group=new Group(),body=new Group();group.name=parked?'Marina maintenance pickup':'Ochre long-bed work pickup';
  group.userData.assetId='coastal-work-pickup';
  const base=parked?0x748675:0xc69444;
  const make=(name:string,color:number,roughness=.76,metalness=0)=>{
    const m=new MeshStandardMaterial({color,roughness,metalness});m.name=name;return m;
  };
  const paint=make('pickup-aged-enamel',base,.43,.26);
  const patina=new MeshPhysicalMaterial({map:paintFinish(seed,base),roughness:.51,metalness:.21,clearcoat:.31,clearcoatRoughness:.35});patina.name='pickup-patinated-panels';
  const black=make('pickup-underframe-and-seals',0x222822,.88),tire=make('pickup-aged-road-rubber',0x232522,.91);
  const steel=make('pickup-satin-stainless',STEEL,.32,.81),liner=make('pickup-scuffed-bed-liner',parked?0x555d50:0x776345,.88,.09);
  const amber=make('pickup-reflectors-and-lashings',0xa66f39,.65,.06),cloth=make('pickup-cabin-upholstery',0x615853,.95);
  const glass=new MeshPhysicalMaterial({color:0xa4b5af,roughness:.11,metalness:.06,transparent:true,opacity:.34,depthWrite:false,side:DoubleSide});glass.name='pickup-cab-glass';
  const lamp=make('headlamp-cover',0xd8d7be,.20,.24),brake=make('taillamp-red',0x9a332a,.30);
  brake.emissive.setHex(0xb52a1f);brake.emissiveIntensity=.13;
  const plate=new MeshStandardMaterial({map:registrationPlate(parked?'MW 032':'CT 486'),roughness:.70});plate.name='pickup-registration';
  const line=(a:P,b:P,r:number,m:Material,r2=r,sides=8)=>rod(body,V(...a),V(...b),r,m,r2,sides);
  const panel=(points:P[],m:Material)=>quad(body,points,m);
  box(body,[.83,.152,4.67],[0,.391,-.025],black,.038);
  for(const side of [-1,1])box(body,[.095,.20,4.73],[side*.54,.418,-.01],black,.019);
  // Long-bed and cab skins are physically separate stampings. Their lower profile runs around the tires.
  function lower(z:number){
    let low=.397;
    for(const center of axle){const d=z-center;if(Math.abs(d)<.445)low=Math.max(low,tireRadius+Math.sqrt(.445**2-d*d));}
    return low;
  }
  const shoulder=(z:number)=>1.188+.036*Math.exp(-((z+2.37)**2)/.36)-.121*smoothstep(1.14,2.63,z);
  const width=(z:number,h:number)=>{
    const fender=Math.max(...axle.map(a=>Math.exp(-(((z-a)/.57)**2))))*.039;
    const end=.070*smoothstep(2.28,2.67,Math.abs(z));
    return .876+.056*Math.sin(Math.PI*h)+fender-end+.017*Math.exp(-(((h-.78)/.12)**2));
  };
  for(const side of [-1,1]){
    for(const [rear,front]of[[-2.60,-.405],[-.376,2.57]]){
      sheet(body,patina,rear,front,9,Math.ceil((front-rear)*35),(z,h)=>{
        const bottom=lower(z),top=shoulder(z);
        return [side*width(z,h),bottom+(top-bottom)*h,z];
      },(z,h)=>[(z+2.61)/5.18,h],side<0);
      // Narrow rolled belt mouldings catch the low sun and follow the crown at both ends.
      for(let i=0;i<16;i++){
        const za=rear+(front-rear)*i/16,zb=rear+(front-rear)*(i+1)/16;
        const vertex=(z:number):P=>[side*(width(z,.83)+.004),shoulder(z)-.120,z];
        line(vertex(za),vertex(zb),.012,steel,.012,6);
      }
    }
    for(const center of axle){
      let prior:P|undefined;
      for(let i=0;i<=27;i++){
        const a=Math.PI*i/27,z=center+.443*Math.cos(a),y=tireRadius+.443*Math.sin(a);
        const here:P=[side*(width(z,0)+.007),Math.max(y,.399),z];
        if(prior)line(prior,here,.017,paint,.017,6);prior=here;
      }
      // Black inner arch closes the daylight above the tire without intersecting its swept cylinder.
      sheet(body,black,0,Math.PI,1,27,(a,h)=>[side*(.647+.248*h),tireRadius+.437*Math.sin(a),center+.437*Math.cos(a)],(a,h)=>[a/Math.PI,h],side>0);
      box(body,[.202,.185,.036],[side*.818,.326,center-.436],tire,.014);
    }
    // Bed rails are pressed caps with a narrow, visible edge all the way down to the floor.
    sheet(body,paint,-2.60,-.405,1,25,(z,h)=>[side*(width(z,1)-h*.095),shoulder(z)-h*.008,z],(z,h)=>[z,h],side<0);
    sheet(body,liner,-2.58,-.43,1,26,(z,h)=>[side*(width(z,1)-.096),.721+(shoulder(z)-.728)*h,z],(z,h)=>[z,h],side>0);
    // The wheel tub rises through the floor on either side of the cargo.
    sheet(body,liner,0,Math.PI,1,20,(a,h)=>[side*(.600+.223*h),.41+.488*Math.sin(a),axle[0]+.521*Math.cos(a)],(a,h)=>[a,h],side<0);
    const tubFace:P[]=[];
    for(let i=0;i<=20;i++){const a=Math.PI*i/20;tubFace.push([side*.599,.41+.488*Math.sin(a),axle[0]+.521*Math.cos(a)]);}
    for(let i=0;i<20;i++){
      const a=tubFace[i],b=tubFace[i+1];
      if(a[1]<.716&&b[1]<.716)continue;
      const pts:P[]=[[a[0],.712,a[2]],a,b,[b[0],.712,b[2]]];if(side>0)pts.reverse();panel(pts,liner);
    }
    // The door closes against a real rocker, vent-wing frame and a stepped division at the fender.
    const flank=(z:number,y:number):P=>{
      const h=clamp((y-lower(z))/(shoulder(z)-lower(z)),0,1);
      return [side*(width(z,h)+.004),y,z];
    };
    const seam=[flank(-.296,1.165),flank(-.296,.57),flank(-.22,.465),flank(.905,.465),flank(1.008,.61),flank(1.015,1.174)];
    for(let i=1;i<seam.length;i++)line(seam[i-1],seam[i],.008,black,.008,5);
    box(body,[.034,.035,.169],[side*.945,1.087,-.118],steel,.009);
    const sill=box(body,[.107,.074,1.53],[side*.877,.422,.295],paint,.018);sill.rotation.z=side*.025;
    const bottomFront:P=[side*.858,1.179,1.065],topFront:P=[side*.725,1.750,.700];
    const bottomBack:P=[side*.865,1.185,-.326],topBack:P=[side*.730,1.745,-.241];
    const glassPoints=[bottomBack,bottomFront,topFront,topBack];panel(glassPoints,glass);
    const pillar:P[]=[bottomBack,[side*.858,1.185,-.185],[side*.731,1.745,-.120],topBack];
    if(side>0)pillar.reverse();panel(pillar,paint);
    line(bottomFront,topFront,.043,paint,.044,9);line(bottomBack,topBack,.055,paint,.048,9);
    line(bottomBack,bottomFront,.032,steel,.030,7);line(topBack,topFront,.023,black,.022,7);
    line([side*.855,1.195,.771],[side*.735,1.713,.635],.014,steel,.014,6);
    line([side*.868,1.212,.773],[side*1.018,1.298,.771],.016,steel);
    box(body,[.161,.095,.09],[side*1.039,1.332,.742],paint,.026);
    box(body,[.134,.073,.012],[side*1.039,1.331,.692],steel,.015);
    const inner=.77;
    box(body,[.075,.40,1.26],[side*inner,.967,.352],cloth,.029);
  }
  // Cab and bonnet surfaces are crowned across their width, following an original raked windscreen.
  sheet(body,paint,-.265,.737,10,20,(z,v)=>{
    const across=v*2-1;return [across*.757,1.762+.071*(1-across*across)-.017*((z-.24)/.53)**2,z];
  },(z,v)=>[z,v],true);
  sheet(body,paint,1.054,2.58,12,27,(z,v)=>{
    const across=v*2-1;return [across*width(z,1),shoulder(z)+.034*(1-across*across)+.011*Math.exp(-(((Math.abs(across)-.71)/.06)**2)),z];
  },(z,v)=>[z,v],true);
  sheet(body,glass,-1,1,5,14,(u,v)=>[u*(.855-.13*v),1.187+.556*v,1.068-.36*v+.031*(1-u*u)*Math.sin(Math.PI*v)],(u,v)=>[(u+1)/2,v],true);
  for(const z of [-.316,1.063]){
    const front=z>0;
    line([-.856,1.180,z],[.856,1.180,z],.025,black,.025,7);
    line([-.723,1.743,front?.710:-.241],[.723,1.743,front?.710:-.241],.026,steel,.026,7);
  }
  // The rear window is a cut opening in a pressed steel panel with a rubber glazing seal.
  const bulkhead=new Shape();bulkhead.moveTo(-.852,1.127);bulkhead.lineTo(.852,1.127);
  bulkhead.lineTo(.748,1.735);bulkhead.quadraticCurveTo(.741,1.771,.693,1.775);
  bulkhead.lineTo(-.693,1.775);bulkhead.quadraticCurveTo(-.741,1.771,-.748,1.735);bulkhead.closePath();
  const window=new Path();window.moveTo(-.641,1.278);
  window.quadraticCurveTo(-.656,1.264,-.661,1.307);window.lineTo(-.615,1.622);
  window.quadraticCurveTo(-.607,1.658,-.571,1.658);window.lineTo(.571,1.658);
  window.quadraticCurveTo(.608,1.658,.615,1.622);window.lineTo(.661,1.307);
  window.quadraticCurveTo(.661,1.278,.624,1.278);window.closePath();bulkhead.holes.push(window);
  const rearZ=(y:number)=>-.364+(y-1.127)*.150;
  const stamping=new ExtrudeGeometry(bulkhead,{depth:.054,bevelEnabled:false,curveSegments:5});
  const points=stamping.getAttribute('position');
  for(let i=0;i<points.count;i++)points.setZ(i,points.getZ(i)+rearZ(points.getY(i)));
  stamping.computeVertexNormals();body.add(new Mesh(stamping,paint));
  const gasket=window.getPoints(4);
  for(let i=1;i<gasket.length;i++){
    const a=gasket[i-1],b=gasket[i];line([a.x,a.y,rearZ(a.y)-.002],[b.x,b.y,rearZ(b.y)-.002],.014,black,.014,7);
  }
  panel([[-.666,1.272,rearZ(1.272)+.016],[.666,1.272,rearZ(1.272)+.016],[.621,1.665,rearZ(1.665)+.016],[-.621,1.665,rearZ(1.665)+.016]],glass);
  line([.183,1.285,rearZ(1.285)+.010],[.183,1.651,rearZ(1.651)+.010],.008,black,.008,6);
  for(const s of [-1,1])line([s*.749,1.754,-.268],[s*.749,1.756,.724],.022,paint,.022,7);
  box(body,[1.68,.420,.076],[0,.968,-.333],paint,.027);
  for(const x of [-.382,.382]){
    box(body,[.542,.160,.490],[x,.822,.195],cloth,.053);
    const seat=box(body,[.542,.450,.13],[x,1.044,-.022],cloth,.043);seat.rotation.x=-.16;
    box(body,[.33,.16,.095],[x,1.334,-.062],cloth,.032);
  }
  box(body,[1.65,.134,.299],[0,1.187,.875],black,.037);
  const steeringRing=new Mesh(new TorusGeometry(.150,.014,7,27),black);steeringRing.position.set(-.417,1.249,.651);steeringRing.rotation.x=-.52;body.add(steeringRing);
  if(!parked){
    const skin=make('pickup-driver-skin',0xa47759,.82),shirt=make('pickup-driver-shirt',0x51655c,.94);
    box(body,[.37,.409,.190],[-.421,1.216,.223],shirt,.064);
    const head=new Mesh(new SphereGeometry(1,13,9),skin);head.position.set(-.423,1.515,.256);head.scale.set(.095,.123,.10);body.add(head);
    const hat=new Mesh(new SphereGeometry(1,13,7,0,Math.PI*2,0,Math.PI*.55),cloth);hat.position.set(-.423,1.568,.256);hat.scale.set(.103,.08,.109);body.add(hat);
    box(body,[.156,.015,.085],[-.423,1.566,.354],cloth,.008);
    for(const s of [-1,1]){
      line([-.42+s*.155,1.352,.233],[-.42+s*.200,1.190,.405],.049,shirt,.044,7);
      line([-.42+s*.200,1.190,.405],[-.42+s*.115,1.277,.616],.039,skin,.03,7);
    }
  }
  // Chrome bumper wraps and recessed headlamp bezels sit in front of a ribbed grille.
  box(body,[1.749,.465,.100],[0,.815,2.536],paint,.038);
  box(body,[1.646,.077,.072],[0,1.040,2.536],paint,.021);
  box(body,[1.609,.238,.051],[0,.915,2.600],steel,.022);
  box(body,[1.034,.187,.030],[0,.919,2.630],black,.015);
  for(let i=0;i<5;i++)box(body,[.990,.012,.018],[0,.842+.036*i,2.649],steel);
  for(const s of [-1,1]){
    box(body,[.251,.163,.036],[s*.653,.917,2.632],lamp,.019);
    box(body,[.164,.047,.030],[s*.698,.704,2.593],amber,.012);
    box(body,[.022,.046,.137],[s*.885,.885,2.278],amber,.011);
    box(body,[.128,.253,.05],[s*.778,.965,-2.638],brake,.018);
    box(body,[.093,.040,.013],[s*.778,.949,-2.667],steel,.006);
    box(body,[.179,.124,.383],[s*.848,.513,-2.497],steel,.024);
    box(body,[.146,.128,.255],[s*.834,.572,2.452],steel,.026);
  }
  box(body,[1.797,.132,.154],[0,.566,2.569],steel,.036);
  box(body,[1.854,.133,.162],[0,.508,-2.586],steel,.032);
  for(const s of [-1,1])box(body,[.235,.020,.127],[s*.648,.584,-2.589],tire,.009);
  box(body,[.453,.192,.022],[0,.536,-2.679],plate,.012);
  // Fitted tailgate and a real hollow bed. The visible rear is the same weathered steel as the flanks.
  const gate=patina.clone();gate.name='pickup-stamped-tailgate';gate.map=paintFinish(seed+73,base,true);
  sheet(body,gate,-.858,.858,9,35,(x,h)=>[x,.635+h*.574,-2.605-.021*Math.sin(Math.PI*h)],(x,h)=>[(x+.858)/1.716,h]);
  box(body,[1.706,.060,.085],[0,1.197,-2.578],paint,.019);
  box(body,[1.650,.486,.037],[0,.953,-2.550],liner,.014);
  box(body,[.204,.049,.029],[0,1.094,-2.632],steel,.010);
  for(const s of [-1,1])box(body,[.051,.087,.032],[s*.809,1.095,-2.623],steel,.009);
  box(body,[1.654,.066,2.133],[0,.706,-1.499],liner,.012);
  box(body,[1.680,.439,.064],[0,.954,-.438],liner,.018);
  for(let i=-8;i<=8;i++)box(body,[.031,.016,2.016],[i*.088,.744,-1.501],liner,.006);
  if(parked){
    box(body,[1.488,.299,.456],[0,.899,-.698],steel,.031);
    box(body,[1.535,.040,.492],[0,1.068,-.698],steel,.013);
    for(const s of [-1,1])box(body,[.079,.039,.013],[s*.446,.996,-.939],black,.007);
  }else{
    // Dock boards fit between the arches. Two webbing straps lead down to bed eyes.
    const wood=make('pickup-weathered-dock-boards',0xa78b62,.93);
    const rng=seededRandom(seed+57);
    for(let i=0;i<4;i++){
      const bx=.139+(i%2)*.143,by=.772+Math.floor(i/2)*.051,bz=-1.492+.018*(i%2);
      box(body,[.136,.048,1.762],[bx,by,bz],wood,.005);
      for(let lineIndex=0;lineIndex<4;lineIndex++){
        const xx=bx+(rng()-.5)*.108,z=bz-.53+rng()*.37;
        line([xx,by+.0246,z],[xx+.007,by+.0246,z+.48+rng()*.32],.0016,liner,.001,4);
      }
    }
    for(const z of [-2.133,-.883]){
      for(const s of [-1,1]){
        const x=s*.672;line([x-.028,.758,z],[x,.798,z],.009,steel);
        line([x,.798,z],[x+.028,.758,z],.009,steel);
      }
      const points:P[]=[[-.672,.798,z],[.069,.849,z],[.353,.849,z],[.672,.798,z]];
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i];panel([[a[0],a[1],z-.021],[b[0],b[1],z-.021],[b[0],b[1],z+.021],[a[0],a[1],z+.021]].reverse() as P[],amber);
      }
      box(body,[.073,.026,.057],[.428,.838,z],steel,.007);
    }
  }
  const exhaust=new Mesh(new CylinderGeometry(.040,.043,.29,12),black);exhaust.position.set(-.565,.370,-2.544);exhaust.rotation.x=Math.PI/2;body.add(exhaust);
  const spare=new Mesh(new CylinderGeometry(.335,.335,.176,26),tire);spare.position.set(0,.396,-2.034);body.add(spare);
  line([-.77,.359,axle[0]],[.77,.359,axle[0]],.053,black,.053,10);
  const differential=new Mesh(new SphereGeometry(1,12,7),black);differential.position.set(0,.356,axle[0]);differential.scale.set(.139,.129,.155);body.add(differential);
  const wheels:Group[]=[];
  for(const side of [-1,1])for(const z of axle){
    const wheel=buildWheel(side,tire,steel,black);wheel.position.set(side*.805,tireRadius,z);
    group.add(wheel);wheels.push(wheel);
  }
  body.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true;});
  group.add(batchStatic(body));
  if(occlusion){
    const contact=new Mesh(new PlaneGeometry(2.63,5.76),occlusion);
    contact.position.set(0,.012,-.006);contact.rotation.x=-Math.PI/2;group.add(contact);
  }
  return {group,wheels,brake,steering:null,wheelRadius:tireRadius,wheelbase:axle[1]-axle[0],beamMount:[0,.92,2.66] as P};
}
