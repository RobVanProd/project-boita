/** Camera and material controls for the local vehicle study; all input geometry comes from the running street. */
import {Box3,Color,DataTexture,DoubleSide,EquirectangularReflectionMapping,FloatType,HalfFloatType,LinearSRGBColorSpace,Matrix3,Mesh,NoToneMapping,OrthographicCamera,PlaneGeometry,SRGBColorSpace,UnsignedByteType,Raycaster,RenderTarget,RGBAFormat,Scene,Vector2,Vector3} from 'three';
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
 async function glass(deg,surroundings=false){
  const dir=normal.clone().multiplyScalar(Math.cos(deg*Math.PI/180)).addScaledVector(transverse,Math.sin(deg*Math.PI/180));
  camera.position.copy(center).addScaledVector(dir,2.2);camera.lookAt(center);camera.fov=38;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  const offsets=[],cosines=[],backHits=[],shells=new Set(),backing={};let middle;const ray=new Raycaster(),heroMeshes=[];
  hero.traverseVisible(o=>{if(o.isMesh&&o!==pane)heroMeshes.push(o)});
  const {width:w,height:h}=renderer.domElement;
  for(let y=-14;y<=14;y+=3)for(let x=-18;x<=18;x+=3){
   const px=Math.floor(w/2)+x,py=Math.floor(h/2)+y;
   ray.setFromCamera(new Vector2(2*(px+.5)/w-1,1-2*(py+.5)/h),camera);
   const hits=ray.intersectObject(pane,false),hit=hits[0];if(!hit)continue;
   const blockers=ray.intersectObjects(heroMeshes,false);if(blockers[0]?.distance<hit.distance-.001)continue;
   shells.add(new Set(hits.map(v=>Math.round(v.distance*1000))).size);
   const back=blockers.find(v=>v.distance>hit.distance+.002);
   if(!back)continue;
   const n=(hit.normal??hit.face.normal).clone().applyNormalMatrix(new Matrix3().getNormalMatrix(pane.matrixWorld));
   if(!middle || Math.abs(x)+Math.abs(y)<middle.distance)middle={distance:Math.abs(x)+Math.abs(y),point:hit.point.clone(),mirrored:ray.ray.direction.clone().reflect(n).normalize(),back,fromEye:ray.ray.direction.clone()};
   cosines.push(Math.abs(ray.ray.direction.dot(n)));offsets.push(4*(py*w+px));
   backHits.push({back,fromEye:ray.ray.direction.clone()});
   backing[back.object.name]=(backing[back.object.name]??0)+1;
  }
  if(offsets.length<4)throw Error('No verified windshield pixels at '+deg+' degrees');
  const results={},images={},sampledY={};
  const sampleY=data=>offsets.map(i=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);
  for(const mode of ['combined','cabin','black','white']){
   pane.visible=mode!=='cabin';pane.material=mode==='black'?black:mode==='white'?white:production;
   await next();const pixels=await capture();results[mode]=rgb(pixels,offsets);
   if(surroundings)sampledY[mode]=sampleY(pixels);
   if(mode==='combined'||mode==='cabin')images[mode]=await shot();
  }
  pane.material=production;pane.visible=true;
  const channel=(a,b)=>a.map((v,i)=>v-b[i]);
  const refl=channel(results.combined,results.black),trans=results.black;
  if(lum(channel(results.white,results.black))<.015||lum(results.cabin)<.00001)throw Error('Unresolved native pane at '+deg+' degrees: '+JSON.stringify(results));
  let site;
  if(surroundings){
   const probe=a.reflections;
   const cameraPosition=camera.position.clone(),cameraRotation=camera.quaternion.clone(),fov=camera.fov,near=camera.near;
   const restoreCamera=()=>{camera.position.copy(cameraPosition);camera.quaternion.copy(cameraRotation);camera.fov=fov;camera.near=near;camera.updateProjectionMatrix();camera.updateMatrixWorld(true)};
   const reflectionView=async(point=middle.point,direction=middle.mirrored,returnCamera=restoreCamera)=>{
    camera.position.copy(point).addScaledVector(direction,.035);
    camera.lookAt(camera.position.clone().add(direction));camera.fov=23;camera.near=.025;
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);pane.visible=false;
    const centrePixels=[];
    for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++)centrePixels.push(4*((Math.floor(h/2)+j)*w+Math.floor(w/2)+i));
    const value=rgb(await capture(),centrePixels),photo=await shot();
    returnCamera();pane.visible=true;return {value,photo};
   };
   // Attribution retains the original pane, exact incident angle and cabin backing.
   const active=probe.active.value,rough=production.roughness;
   probe.active.value=0;
   const skyImage=rgb(await capture(),offsets);
   images.sky=await shot();
   pane.material=black;
   const skyOnly=channel(skyImage,rgb(await capture(),offsets));
   pane.material=production;probe.active.value=active;
   production.roughness=.18;
   const broad=await capture(),rougher=channel(rgb(broad,offsets),trans);images.rough=await shot();
   const rasterIndex=new Map(offsets.map((offset,i)=>[offset,i]));
   function contrast(samples){
    const weighted=samples.map((v,i)=>v-sampledY.black[i]);
    let power=0,pairs=0;
    for(let i=0;i<offsets.length;i++)for(const step of [3*4,3*w*4]){
      const j=rasterIndex.get(offsets[i]+step);if(j===undefined)continue;
      power+=(weighted[j]-weighted[i])**2;pairs++;
    }
    return {pairs,gradientRms:pairs?Math.sqrt(power/pairs):0,mean:weighted.reduce((u,v)=>u+v,0)/weighted.length};
   }
   const edgeContrast={spacingPixels:3,actual:contrast(sampledY.combined),rougher:contrast(sampleY(broad))};
   production.roughness=rough;
   const environment=await reflectionView();images.mirror=environment.photo;
   pane.visible=false;
   const cabinChannels={};
   for(const name of ['albedo','direct','indirect','visibility'])cabinChannels[name]=rgb((await a.captureLinear(name)).data,offsets);
   pane.visible=true;
   // A finite object crossing the reflected ray tests whether a scene change can enter the captured probe.
   let movingCard=null;
   if(deg===45){
    const mat=new MeshBasicNodeMaterial({color:0xff1208,side:DoubleSide,fog:false});
    const card=new Mesh(new PlaneGeometry(1.2,.9),mat);card.name='Reflection study moving witness';
    card.position.copy(middle.point).addScaledVector(middle.mirrored,2.5);card.lookAt(middle.point);scene.add(card);card.updateMatrixWorld(true);
    const observed=await reflectionView();images.mirrorCard=observed.photo;
    const paneWithCard=channel(rgb(await capture(),offsets),trans);images.paneCard=await shot();
    movingCard={distance:2.5,size:[1.2,.9],directRayWithCard:observed.value,paneWithCard};
    const path=[];
    const centerOffsets=[];
    for(let row=-4;row<=4;row++)for(let col=-4;col<=4;col++)centerOffsets.push(4*((Math.floor(h/2)+row)*w+Math.floor(w/2)+col));
    for(const [tag,travel] of [['left',-.85],['center',0],['right',.85]]){
     const cameraHere=()=>{restoreCamera();camera.position.addScaledVector(transverse,travel);camera.lookAt(center);camera.updateMatrixWorld(true)};
     cameraHere();
     ray.setFromCamera(new Vector2(0,0),camera);
     const hit=ray.intersectObject(pane,false)[0];
     if(!hit)throw Error('Moving-camera ray missed the windshield');
     const n=(hit.normal??hit.face.normal).clone().applyNormalMatrix(new Matrix3().getNormalMatrix(pane.matrixWorld));
     const mirrored=ray.ray.direction.clone().reflect(n).normalize();
     const sample={travel,eye:camera.position.toArray(),point:hit.point.toArray(),direction:mirrored.toArray()};
     for(const present of [false,true]){
      card.visible=present;
      const onPane=rgb(await capture(),centerOffsets),direct=await reflectionView(hit.point,mirrored,cameraHere);
      sample[present?'present':'absent']={pane:onPane,ray:direct.value};
      if(present){images[tag+'Ray']=direct.photo;images[tag+'Pane']=await shot();}
     }
     path.push(sample);
    }
    movingCard.cameraPath=path;restoreCamera();
    scene.remove(card);card.geometry.dispose();mat.dispose();
   }
   // Cosine-weighted rays from the visible backing into its outward hemisphere.
   // Original shell glass is transmissive in this binary opening test. Opaque cabin surfaces stop a ray.
   const openingRay=new Raycaster();openingRay.far=6;
   function opening({back,fromEye}){
    const worldN=new Matrix3().getNormalMatrix(back.object.matrixWorld);
    const backN=(back.normal??back.face.normal).clone().applyNormalMatrix(worldN);
    if(backN.dot(fromEye)>0)backN.negate();
    const tangent=new Vector3(1,0,0);
    if(Math.abs(tangent.dot(backN))>.9)tangent.set(0,0,1);
    tangent.addScaledVector(backN,-tangent.dot(backN)).normalize();
    const bitan=backN.clone().cross(tangent),start=back.point.clone().addScaledVector(backN,.002);
    const field=a.field.sampleAt(back.point,backN);
    let open=0,openAboveHorizon=0,upward=0;
    for(let i=0;i<96;i++){
     const u=(i+.5)/96,t=i*Math.PI*(3-Math.sqrt(5));
     const dir=backN.clone().multiplyScalar(Math.sqrt(1-u)).addScaledVector(tangent,Math.sqrt(u)*Math.cos(t)).addScaledVector(bitan,Math.sqrt(u)*Math.sin(t));
     openingRay.set(start,dir);
     // Keep other triangles of the backing mesh. Skip only the emitting face;
     // a seat back or limb belonging to that very mesh can close the opening.
     const blocked=openingRay.intersectObjects(heroMeshes,false).some(hit=>{
      if(hit.object===back.object&&hit.faceIndex===back.faceIndex)return false;
      const m=Array.isArray(hit.object.material)?hit.object.material[hit.face.materialIndex]:hit.object.material;
      return !/glass|windshield/i.test(m.name);
     });
     if(dir.y>0)upward++;
     if(!blocked){open++;if(dir.y>0)openAboveHorizon++;}
    }
    return {object:back.object.name,point:back.point.toArray(),fieldSkyVisibility:field.skyVisibility,
      fieldVisibility:field.visibility,fieldBounceE:field.bounceIrradiance.toArray(),open,openAboveHorizon,upward,samples:96};
   }
   const surveyMaterials=new Map();
   for(const object of heroMeshes)for(const m of [].concat(object.material)){
    if(!surveyMaterials.has(m)){surveyMaterials.set(m,m.side);m.side=DoubleSide;}
   }
   let loci;
   try{
    loci=[...new Set([0,.25,.5,.75,1].map(q=>Math.round(q*(backHits.length-1))))].map(i=>opening(backHits[i]));
   }finally{
    for(const [m,originalSide] of surveyMaterials)m.side=originalSide;
   }
   const cabinOpening={distance:6,originOffset:.002,loci};
   site={actual:refl,skyOnly,rougher,roughness:rough,roughnessControl:.18,cabinChannels,mirrorDirection:middle.mirrored.toArray(),point:middle.point.toArray(),directRay:environment.value,movingCard,
    cabinOpening,edgeContrast,captureCentre:[-36.8,4.05,-15]};
  }
  return {images,data:{site,requestedAngle:deg,actualMeanAngle:cosines.reduce((t,c)=>t+Math.acos(c)*180/Math.PI,0)/cosines.length,sampledRays:offsets.length,rayDepths:[...shells],backing,camera:camera.matrixWorld.toArray(),independentPolarizationsF:cosines.map(c=>sheetF(c,true)).reduce((a,b)=>a+b)/cosines.length,priorModelF:cosines.map(c=>sheetF(c,false)).reduce((a,b)=>a+b)/cosines.length,measuredF:lum(channel(results.white,results.black)),linear:results,reflectedRGB:round(refl),transmittedRGB:round(trans),reflectedShare:lum(refl)/lum(results.combined),pane:glInfo}};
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
  const maps=textureInventory(),wrong=maps.filter(m=>{const color=/_diff_|-diff\.|-albedo\.|station-oak\/sprigs\.png$/.test(m.url);return color?(m.colorSpace!=='srgb'):(m.colorSpace==='srgb')});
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
