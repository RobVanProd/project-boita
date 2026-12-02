import { Box3, BoxGeometry, Color, DoubleSide, Frustum, Matrix3, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector2, Vector3 } from 'three';
import {readLinearTarget} from '../../src/renderer/transport-inspection';
import {windshieldFrame} from '../../src/atmosphere/windshield-reflections';

export function windshieldStudy(){
 const a=window.__BIOTA_TRANSPORT__, {scene,camera,renderer,windshieldReflections:system}=a;
 if(!system)throw Error('Hero windshield capture unavailable');
 a.stopLoop(); scene.updateMatrixWorld(true);
 const pane=scene.getObjectByName('BodyWindshield'), hero=scene.getObjectByName('CarConcept-unbranded-licensed-hero');
 const all=hero.parent, pickup=all.children.find(o=>o.userData.cityVehicleId==='city-04');
 if(!pickup)throw Error('Production City Sample pickup missing');
 for(const car of all.children)if(car!==pickup&&car!==hero&&car.isGroup)car.visible=false;
 const {center,normal}=windshieldFrame(pane.geometry);
 center.applyMatrix4(pane.matrixWorld); normal.applyNormalMatrix(new Matrix3().getNormalMatrix(pane.matrixWorld));
 const horizontal=normal.clone().setY(0).normalize(), across=new Vector3(0,1,0).cross(horizontal);
 const direction=horizontal.clone().addScaledVector(across,.27).setY(.32).normalize();
 const eye=direction.clone().reflect(normal).negate();
 camera.position.copy(center).addScaledVector(eye,3.3);camera.lookAt(center);camera.fov=26;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
 const donor=system.fleets.find(v=>v.root===pickup);
 const originals=donor.parts.map(p=>p.proxy.material);
 const mats=[0,1].map(c=>new MeshBasicMaterial({color:new Color(c,c,c),toneMapped:false,side:DoubleSide}));
 const changeDonor=mode=>donor.parts.forEach((p,i)=>{p.proxy.material=mode==='authored'?originals[i]:mats[mode]});
 const roadY=pickup.position.y;
 pickup.rotation.y=Math.atan2(across.x,across.z);
 const place=offset=>{
   pickup.position.copy(center).addScaledVector(direction,4.0).addScaledVector(across,offset);pickup.position.y=roadY+1.45;
   pickup.updateWorldMatrix(true,true);
 };
 place(0);
 const blocker=new Mesh(new BoxGeometry(2.8,2.5,.14),new MeshBasicMaterial({color:0x676466}));
 blocker.name='windshield-control-opaque-blocker';
 blocker.position.copy(center).addScaledVector(direction,1.8);
 blocker.rotation.y=Math.atan2(direction.x,direction.z);
 let removeBlocker;
 const block=on=>{
  removeBlocker?.();removeBlocker=undefined;scene.remove(blocker);
  if(on){scene.add(blocker);removeBlocker=system.trackBlockers(blocker)}
 };
 const [w,h]=renderer.getDrawingBufferSize(new Vector2()).toArray();
 const screen=(v)=>{const p=v.clone().project(camera);return [(p.x*.5+.5)*w,(.5-.5*p.y)*h]};
 const corners=[];const av=pane.geometry.attributes.position;
 for(let i=0;i<av.count;i++)corners.push(screen(new Vector3().fromBufferAttribute(av,i).applyMatrix4(pane.matrixWorld)));
 const ext=[Math.min(...corners.map(c=>c[0])),Math.min(...corners.map(c=>c[1])),Math.max(...corners.map(c=>c[0])),Math.max(...corners.map(c=>c[1]))];
 const ray=new Raycaster(),normals=new Matrix3().getNormalMatrix(pane.matrixWorld),samples=[];
 const heroMeshes=[];hero.traverseVisible(o=>{if(o.isMesh&&o!==pane&&!o.material.transparent)heroMeshes.push(o)});
 for(let sy=0;sy<14;sy++)for(let sx=0;sx<27;sx++){
   const x=Math.floor(ext[0]+(sx+.5)*(ext[2]-ext[0])/27),y=Math.floor(ext[1]+(sy+.5)*(ext[3]-ext[1])/14);
   if(x<0||x>=w||y<0||y>=h)continue;
   ray.setFromCamera(new Vector2(2*(x+.5)/w-1,1-2*(y+.5)/h),camera);
   const hit=ray.intersectObject(pane,false)[0];if(!hit)continue;
   if(ray.intersectObjects(heroMeshes,false)[0]?.distance<hit.distance-.003)continue;
   const n=(hit.normal??hit.face.normal).clone().applyNormalMatrix(normals);
   samples.push({point:hit.point.clone(),dir:ray.ray.direction.clone().reflect(n),x,y,edge:sx<=5||sx>=21||sy<=2||sy>=11});
 }
 if(samples.length<40)throw Error('Insufficient native pane coverage');
 const next=()=>new Promise(requestAnimationFrame);
 const shot=async()=>{
   a.pipeline.resetHistory();for(let j=0;j<12;j++){await next();a.pipeline.render()}
   return renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1];
 };
 const capture=async()=>(await a.captureLinear('beauty-linear')).data;
 const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
 const visibleDonors=donor.parts.filter(p=>p.source.visible&&p.ancestors.every(o=>o.visible)).map(p=>p.source);
 async function pose(offset,blocked=false,images=false){
   place(offset);block(blocked);changeDonor('authored');
   system.enabled=false;const fallback=images?await shot():null;
   system.enabled=true;const near=images?await shot():null;
   changeDonor(0);const black=await capture();changeDonor(1);const white=await capture();changeDonor('authored');
   const groups={all:[0,0,0,0],edge:[0,0,0,0],middle:[0,0,0,0]},detected=[],expected=[];
   for(const s of samples){
     ray.set(s.point.clone().addScaledVector(s.dir,.006),s.dir);ray.near=0;ray.far=14;
     const carHit=ray.intersectObjects(visibleDonors,false)[0];
     const blockHit=blocked?ray.intersectObject(blocker,false)[0]:null;
     const self=carHit?ray.intersectObjects(heroMeshes,false)[0]:undefined;
     const truth=!!carHit&&!(self?.distance<carHit.distance)&&!(blockHit?.distance<carHit.distance);
     const i=4*(s.y*w+s.x),delta=[0,1,2].map(k=>white[i+k]-black[i+k]);
     const effective=delta.reduce((a,b)=>a+b)/3>.012;
     for (const g of [groups.all,s.edge?groups.edge:groups.middle])g[(truth?0:2)+(effective?0:1)]++;
     if(effective)detected.push(s.x);if(truth)expected.push(s.x);
   }
   return {offset,blocked,offScreen:!frustum.intersectsBox(new Box3().setFromObject(pickup)),pickup:pickup.position.toArray(),groups,detectedX:detected.length?detected.reduce((x,y)=>x+y,0)/detected.length:null,rayHitX:expected.length?expected.reduce((x,y)=>x+y,0)/expected.length:null,near,fallback};
 }
 // On each path, read the pane on the *first* render after changing the
 // pickup transform. The two registered paths cancel the cabin and the sky.
 async function motion(){
   block(false);system.enabled=true;
   const offsets=[-2.25,-1.5,-.75,0,.75,1.5,2.25];
   const frames=[[],[]];
   for(const value of [0,1]){
     changeDonor(value);
     for(const x of offsets){
       place(x);const pixels=await capture();
       frames[value].push(samples.map(s=>{
         const i=4*(s.y*w+s.x);return (pixels[i]+pixels[i+1]+pixels[i+2])/3;
       }));
     }
   }
   changeDonor('authored');
   return offsets.map((x,k)=>{
     const selected=samples.filter((_,i)=>frames[1][k][i]-frames[0][k][i]>.012);
     return {offset:x,rays:selected.length,firstFrameCentroidX:selected.length?selected.reduce((sum,s)=>sum+s.x,0)/selected.length:null};
   });
 }
 async function depthStudy(){
   block(false);place(0);system.enabled=true;
   changeDonor(0);const black=await capture();changeDonor(1);const white=await capture();changeDonor('authored');
   const {width,height,data}=await readLinearTarget(renderer,system.target,1);
   const probe=system.view,origin=probe.position,forward=probe.getWorldDirection(new Vector3()),scratch=new Vector3();
   function sample(point){
     const clip=scratch.copy(point).project(probe),u=clip.x*.5+.5,v=.5-clip.y*.5;
     if(u<0||u>=1||v<0||v>=1)return {inside:false,depth:0,tag:0,alpha:0};
     const i=4*(Math.floor(v*height)*width+Math.floor(u*width));
     return {inside:true,depth:data[i],tag:data[i+1],alpha:data[i+3]};
   }
   function march(s,stepRatio=1.50,stepOffset=.07,maxSteps=12,bisections=5){
     const slope=forward.dot(s.dir),offset=forward.dot(s.point.clone().sub(origin));
     if(slope<=.25)return 'outside capture direction';
     const get=t=>sample(s.point.clone().addScaledVector(s.dir,t));
     let low=.05,high=0;
     for(let k=0;k<maxSteps;k++){
       const t=low*stepRatio+stepOffset,h=get(t);
       if(h.inside&&h.alpha>.5&&h.depth<=offset+slope*t){high=t;break}
       low=t;
     }
     if(!high)return 'no crossing';
     for(let k=0;k<bisections;k++){
       const t=(low+high)/2,h=get(t);
       if(h.alpha>.5&&h.depth<=offset+slope*t)high=t;else low=t;
     }
     const h=get(high),err=Math.abs(offset+slope*high-h.depth);
     if(!h.inside||!h.alpha)return 'left capture';
     if(high>14)return 'outside world radius';
     if(h.tag<.5)return 'static block at crossing';
     if(err>.20)return 'depth discontinuity';
     return 'donor';
   }
   const rows=[];
   for(const s of samples){
     const i=4*(s.y*w+s.x);
     const delta=([0,1,2].reduce((sum,k)=>sum+white[i+k]-black[i+k],0))/3;
     ray.set(s.point.clone().addScaledVector(s.dir,.006),s.dir);ray.near=0;ray.far=14;
     const hit=ray.intersectObjects(visibleDonors,false)[0];
     const self=hit?ray.intersectObjects(heroMeshes,false)[0]:null;
     const truth=!!hit&&!(self?.distance<hit.distance);
     let reprojection=null;
     if(truth){
       const h=sample(hit.point),targetZ=forward.dot(hit.point.clone().sub(origin));
       reprojection={...h,targetDepth:targetZ,errorMetres:Math.abs(h.depth-targetZ)};
     }
     rows.push({x:s.x,y:s.y,edge:s.edge,truth,observed:delta>.012,delta,
       shippingMarch:march(s),fineMarch:march(s,1.12,.024,40,8),reprojection});
   }
   return {resolution:[width,height],worldEye:origin.toArray(),worldForward:forward.toArray(),rows};
 }
 async function timing(){
   place(0);block(false);changeDonor('authored');system.enabled=true;
   for(let i=0;i<15;i++){await next();system.prepare(camera)}
   window.__worldTimes.arm();const cpu=[];
   for(let i=0;i<32;i++){
    await next();place(.28*Math.sin(i*.38));
    const start=performance.now();system.prepare(camera);cpu.push(performance.now()-start);
   }
   const gpu=await window.__worldTimes.collect(32);
   const onOff=[];
   for(const enabled of [false,true,true,false]){
    system.enabled=enabled;
    for(let j=0;j<6;j++){await next();a.pipeline.render()}
    const costs=[];
    for(let i=0;i<24;i++){await next();place(.28*Math.sin(i*.38));const start=performance.now();a.pipeline.render();costs.push(performance.now()-start)}
    onOff.push({enabled,cpu:costs});
   }
   return {captureCpu:cpu,captureGpu:gpu.frames,stages:gpu.stages,fullSubmission:onOff};
 }
 return {pose,motion,depthStudy,timing,info:{resolution:[w,h],captureResolution:system.target.width,paneBox:ext,sampleCount:samples.length,normal:normal.toArray(),registrationLiftMetres:1.45,center:center.toArray(),eye:camera.position.toArray(),direction:direction.toArray(),vehicle:pickup.userData.cityVehicleId,source:pickup.userData.sourceAsset}};
}
