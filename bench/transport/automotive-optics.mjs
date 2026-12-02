/** Camera and material controls for the local vehicle study; all input geometry comes from the running street. */
import {Box3,Color,DataTexture,DoubleSide,EquirectangularReflectionMapping,FloatType,HalfFloatType,LinearSRGBColorSpace,Mesh,NoToneMapping,OrthographicCamera,PlaneGeometry,SRGBColorSpace,UnsignedByteType,Raycaster,RenderTarget,RGBAFormat,Scene,Vector2,Vector3} from 'three';
import {MeshBasicNodeMaterial,PMREMGenerator} from 'three/webgpu';
import {texture,vec3} from 'three/tsl';
import {textureInventory} from '../../src/materials/textures';
import {readLinearTarget} from '../../src/renderer/transport-inspection';

const lum=rgb=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
const round=v=>v.map(x=>Math.round(x*10000)/10000);
function sheetF(cosine,polarized){
 const c=Math.min(1,Math.max(0,cosine)), n=1.5, t=Math.sqrt(1-(1-c*c)/(n*n));
 const s=((c-n*t)/(c+n*t))**2,p=((n*c-t)/(n*c+t))**2;
 if(polarized)return s/(1+s)+p/(1+p);
 const f=.5*(s+p);
 return 2*f/(1+f);
}
function texInfo(m){
 return Object.fromEntries(['map','normalMap','roughnessMap','metalnessMap','clearcoatMap','clearcoatNormalMap'].filter(k=>m[k]).map(k=>[k,{name:m[k].name,space:m[k].colorSpace}]));
}
export function vehicleOptics(){
 const a=window.__BIOTA_TRANSPORT__,{camera,scene,renderer}=a;
 a.stopLoop();scene.updateMatrixWorld(true);
 const pane=scene.getObjectByName('BodyWindshield'), hero=scene.getObjectByName('CarConcept-unbranded-licensed-hero');
 if(!hero||!pane?.material?.opacityNode)throw Error('Need the real Car Concept windshield');
 const production=pane.material,geom=pane.geometry,index=geom.index,pos=geom.getAttribute('position');
 const center=new Vector3(),normal=new Vector3();let area2=0;
 for(let i=0;i<(index?.count??pos.count);i+=3){
  const v=[0,1,2].map(k=>new Vector3().fromBufferAttribute(pos,index?index.getX(i+k):i+k).applyMatrix4(pane.matrixWorld));
  const cross=v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])),w=cross.length();
  center.addScaledVector(v[0].add(v[1]).add(v[2]).multiplyScalar(1/3),w);normal.add(cross);area2+=w;
 }
 center.divideScalar(area2);normal.normalize();if(normal.y<0)normal.negate();
 const transverse=new Vector3(0,1,0).cross(normal).normalize();
 const mask=value=>{const m=new MeshBasicNodeMaterial({side:DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,fog:false});m.colorNode=vec3(value);m.opacityNode=production.opacityNode;return m};
 const black=mask(0),white=mask(1);
 async function capture(){
  return (await a.captureLinear('beauty-linear')).data;
 }
 function rgb(data,offsets){const sum=[0,0,0];for(const i of offsets)for(let j=0;j<3;j++)sum[j]+=data[i+j];return sum.map(v=>v/offsets.length)}
 const next=()=>new Promise(requestAnimationFrame);
 async function shot(){a.pipeline.resetHistory();for(let i=0;i<24;i++){await next();a.pipeline.render()}return renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]}
 const glInfo={material:production.name,linearColor:production.color.toArray(),textureSlots:texInfo(production),roughness:production.roughness,metalness:production.metalness,thickness:production.thickness,meshArea:area2/2,triangles:(index?.count??pos.count)/3,center:center.toArray(),normal:normal.toArray(),exposure:renderer.toneMappingExposure,toneMapping:renderer.toneMapping,outputSpace:renderer.outputColorSpace,workingSpace:LinearSRGBColorSpace};
 async function glass(deg){
  const dir=normal.clone().multiplyScalar(Math.cos(deg*Math.PI/180)).addScaledVector(transverse,Math.sin(deg*Math.PI/180));
  camera.position.copy(center).addScaledVector(dir,2.2);camera.lookAt(center);camera.fov=38;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  const offsets=[],cosines=[],shells=new Set(),backing={};const ray=new Raycaster(),heroMeshes=[];
  hero.traverse(o=>{if(o.isMesh&&o!==pane&&o.visible)heroMeshes.push(o)});
  const {width:w,height:h}=renderer.domElement;
  for(let y=-14;y<=14;y+=3)for(let x=-18;x<=18;x+=3){
   const px=Math.floor(w/2)+x,py=Math.floor(h/2)+y;
   ray.setFromCamera(new Vector2(2*(px+.5)/w-1,1-2*(py+.5)/h),camera);
   const hits=ray.intersectObject(pane,false),hit=hits[0];if(!hit)continue;
   const blockers=ray.intersectObjects(heroMeshes,false);if(blockers[0]?.distance<hit.distance-.001)continue;
   shells.add(new Set(hits.map(v=>Math.round(v.distance*1000))).size);
   const back=blockers.find(v=>v.distance>hit.distance+.002);
   if(!back)continue;
   const n=(hit.normal??hit.face.normal).clone().transformDirection(pane.matrixWorld);
   cosines.push(Math.abs(ray.ray.direction.dot(n)));offsets.push(4*(py*w+px));
   backing[back.object.name]=(backing[back.object.name]??0)+1;
  }
  if(offsets.length<4)throw Error('No verified windshield pixels at '+deg+' degrees');
  const results={},images={};
  for(const mode of ['combined','cabin','black','white']){
   pane.visible=mode!=='cabin';pane.material=mode==='black'?black:mode==='white'?white:production;
   await next();results[mode]=rgb(await capture(),offsets);
   if(mode==='combined'||mode==='cabin')images[mode]=await shot();
  }
  pane.material=production;pane.visible=true;
  const channel=(a,b)=>a.map((v,i)=>v-b[i]);
  const refl=channel(results.combined,results.black),trans=results.black;
  if(lum(channel(results.white,results.black))<.015||lum(results.cabin)<.00001)throw Error('Unresolved native pane at '+deg+' degrees: '+JSON.stringify(results));
  return {images,data:{requestedAngle:deg,actualMeanAngle:cosines.reduce((t,c)=>t+Math.acos(c)*180/Math.PI,0)/cosines.length,sampledRays:offsets.length,rayDepths:[...shells],backing,camera:camera.matrixWorld.toArray(),independentPolarizationsF:cosines.map(c=>sheetF(c,true)).reduce((a,b)=>a+b)/cosines.length,priorModelF:cosines.map(c=>sheetF(c,false)).reduce((a,b)=>a+b)/cosines.length,measuredF:lum(channel(results.white,results.black)),linear:results,reflectedRGB:round(refl),transmittedRGB:round(trans),reflectedShare:lum(refl)/lum(results.combined),pane:glInfo}};
 }
 async function colorAudit(){
  const size=32,rt=new RenderTarget(size,size,{type:HalfFloatType}),room=new Scene(),eye=new OrthographicCamera(-1,1,1,-1,.1,3);
  eye.position.z=1;eye.lookAt(0,0,0);eye.updateMatrixWorld(true);
  const mat=new MeshBasicNodeMaterial(),quad=new Mesh(new PlaneGeometry(2,2),mat);
  room.add(quad);
  const mode=renderer.toneMapping,exp=renderer.toneMappingExposure,rows=[];
  const tex=()=>new DataTexture(new Uint8Array([128,128,128,255]),1,1,RGBAFormat,UnsignedByteType);
  try{
   for(const color of [true,false]){
    const t=tex();if(color)t.colorSpace=SRGBColorSpace;t.needsUpdate=true;
    mat.colorNode=texture(t).rgb;mat.needsUpdate=true;
    renderer.setRenderTarget(rt);renderer.render(room,eye);renderer.setRenderTarget(null);
    const result=await readLinearTarget(renderer,rt),linear=result.data[(16*32+16)*4];
    renderer.toneMapping=NoToneMapping;renderer.toneMappingExposure=1;
    await next();renderer.render(room,eye);
    const canvas=renderer.domElement,probe=document.createElement('canvas');probe.width=probe.height=1;
    const ctx=probe.getContext('2d');ctx.drawImage(canvas,canvas.width/2,canvas.height/2,1,1,0,0,1,1);
    const srgb=ctx.getImageData(0,0,1,1).data[0];
    rows.push({role:color?'sRGB colour':'linear data',inputByte:128,sceneLinear:linear,outputByteWithToneMappingDisabled:srgb});
    renderer.toneMapping=mode;renderer.toneMappingExposure=exp;t.dispose();
   }
  }finally{renderer.setRenderTarget(null);renderer.toneMapping=mode;renderer.toneMappingExposure=exp;rt.dispose();quad.geometry.dispose();mat.dispose();}
  const maps=textureInventory(),wrong=maps.filter(m=>{const color=/_diff_|-diff\.|-albedo\./.test(m.url);return color?(m.colorSpace!=='srgb'):(m.colorSpace==='srgb')});
  if(Math.abs(rows[0].sceneLinear-.21586)>.003||Math.abs(rows[1].sceneLinear-128/255)>.003||Math.abs(rows[0].outputByteWithToneMappingDisabled-128)>1||Math.abs(rows[1].outputByteWithToneMappingDisabled-188)>1)throw Error('Color probe failed '+JSON.stringify(rows));
  return {rows,maps,reviewRoleAssignments:wrong,productionExposure:exp,productionToneMapping:mode,output:renderer.outputColorSpace};
 }
 async function paint(){
  const fleet=scene.getObjectByName('Coastal traffic and parked vehicles');
  const car=fleet.children.filter(o=>o.userData.cityVehicleId==='city-04').sort((l,r)=>Math.abs(l.position.z+23)-Math.abs(r.position.z+23))[0];
  if(!car)throw Error('Paint study needs the incorporated local City pickup');
  const mounted=car.clone(true),studio=new Scene();studio.background=new Color(.016,.016,.016);
  mounted.position.set(0,0,0);mounted.quaternion.identity();studio.add(mounted);
  const w=512,h=256,data=new Float32Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const u=(x+.5)/w,v=(y+.5)/h;
   const lamp=([[.16,.62],[.44,.58],[.71,.62],[.90,.58]]).some(([a,b])=>Math.abs(u-a)<.082&&Math.abs(v-b)<.015);
   const value=lamp?5:.045;data.set([value,value,value,1],4*(y*w+x));
  }
  const e=new DataTexture(data,w,h,RGBAFormat,FloatType);e.mapping=EquirectangularReflectionMapping;e.colorSpace=LinearSRGBColorSpace;e.needsUpdate=true;
  const gen=new PMREMGenerator(renderer),pm=gen.fromEquirectangular(e);studio.environment=pm.texture;
  const surfaces=[],overrides=new Map();
  mounted.traverse(o=>{if(!o.isMesh)return;const clone=m=>{
   if(overrides.has(m))return m;
   const copy=m;const originalEnv=copy.envNode;copy.envNode=null;copy.needsUpdate=true;
   if(m.userData.cityVehiclePaint||/bodypaint|paint_body/i.test(m.name))surfaces.push({name:m.name,materialType:m.type,baseColor:m.color?.toArray(),roughness:m.roughness,metalness:m.metalness,clearcoat:m.clearcoat??null,clearcoatRoughness:m.clearcoatRoughness??null,textures:texInfo(m)});
   overrides.set(m,originalEnv);return copy;
  };o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);});
  const bounds=new Box3().setFromObject(mounted),c=bounds.getCenter(new Vector3());
  camera.fov=35;camera.position.set(c.x+3.15,c.y+.72,c.z-5.6);camera.lookAt(c);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  async function pose(deg){mounted.rotation.y=deg*Math.PI/180;mounted.updateMatrixWorld(true);await next();renderer.render(studio,camera);return renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]}
  return {pose,info:{surfaces,dimensions:bounds.getSize(new Vector3()).toArray(),light:'four rectangular neutral 5.0 radiance strips against 0.045, luminance in scene-linear relative units',sun:false},dispose:()=>{overrides.forEach((env,m)=>{m.envNode=env;m.needsUpdate=true});pm.dispose();e.dispose();gen.dispose()}};
 }
 return {glass,paint,colorAudit};
}
