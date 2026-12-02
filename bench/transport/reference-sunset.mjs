import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const [base,out]=process.argv.slice(2);
if(!base||!out)throw Error('Usage: node bench/transport/reference-sunset.mjs LOOPBACK_URL OUTPUT');
const url=new URL(base);
if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Loopback required');
url.search=new URLSearchParams({preset:'V0',weather:'sunset',time:'42',freeze:'1',transportFixture:'1',quality:'high',hideUI:'1'});
const browser=await chromium.launch({channel:'chrome',headless:true});
await mkdir(out,{recursive:true});
try{
 const p=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 await p.goto(url.href,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__BIOTA__?.ready,null,{timeout:150000});
 const data=await p.evaluate(async()=>{
  const s=window.__BIOTA_TRANSPORT__,c=s.camera,sky=s.atmosphere,hero=s.scene.getObjectByName('CarConcept-unbranded-licensed-hero');
  if(!hero)throw Error('Missing street scale witness');
  s.stopLoop();
  const sun=sky.state.sunDirection.clone(),fov=43;let eyeHeight=2.25,distance=6.5,side=0;
  c.fov=fov;c.updateProjectionMatrix();
  // The connected white solar core on the 720x405 reference proxy spans x=274..289 and y=88..104.
  const goal=[2*282/720-1,1-2*96/405];let yaw=Math.atan2(sun.x,sun.z),pitch=0;
  function project(y,p){
   const forward=sun.clone().set(Math.sin(y)*Math.cos(p),Math.sin(p),Math.cos(y)*Math.cos(p));
   c.position.copy(hero.position);c.position.x-=distance*Math.sin(y);c.position.z-=distance*Math.cos(y);c.position.y+=eyeHeight;c.position.x-=side*Math.cos(y);c.position.z+=side*Math.sin(y);
   c.lookAt(c.position.clone().add(forward));c.updateMatrixWorld(true);
   const q=c.position.clone().addScaledVector(sun,100).project(c);return [q.x,q.y];
  }
  for(let i=0;i<7;i++){const q=project(yaw,pitch),dy=project(yaw+.0001,pitch),dp=project(yaw,pitch+.0001);
   const a=(dy[0]-q[0])/.0001,b=(dp[0]-q[0])/.0001,d=(dy[1]-q[1])/.0001,e=(dp[1]-q[1])/.0001,dx=goal[0]-q[0],dz=goal[1]-q[1];
   yaw+=(dx*e-b*dz)/(a*e-b*d);pitch+=(a*dz-d*dx)/(a*e-b*d);
  }
  const corners=[];
  hero.traverseVisible(o=>{if(!o.isMesh||!o.layers.test(c.layers))return;const a=o.geometry.attributes.position;if(!a)return;
   for(let i=0;i<a.count;i+=Math.max(1,Math.floor(a.count/180)))corners.push(sun.clone().fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld));
  });
  function bounds(){
   project(yaw,pitch);let l=1,r=0,t=1,b=0;
   for(const point of corners){const v=point.clone().project(c),x=(v.x+1)/2,y=(1-v.y)/2;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
   return {left:l,right:r,top:t,bottom:b,width:r-l,cx:(r+l)/2};
  }
  // The source car occupies ~25% of frame width, centred horizontally, with tyres at v=.954.
  // Fit screen occupancy as a scale cue; road layout and the hero design differ between scenes.
  for(let i=0;i<12;i++){
   const b=bounds();distance*=Math.max(.85,Math.min(1.15,b.width/.255));
   const x=bounds();side+=(x.cx-.5)*(2*distance*Math.tan(fov*Math.PI/360)*c.aspect);
   const v=bounds();eyeHeight+=(.954-v.bottom)*(2*distance*Math.tan(fov*Math.PI/360));
  }
  const carBounds=bounds(),q=project(yaw,pitch);s.pipeline.resetHistory();
  for(let i=0;i<64;i++){await new Promise(requestAnimationFrame);s.pipeline.render()}
  const forward=sun.clone();c.getWorldDirection(forward);
  const horizon=c.position.clone().addScaledVector(forward.clone().setY(0).normalize(),100).project(c);
  return {settings:{sourceFrame:'4faa5bfd',referenceRaster:[3840,2160],referenceSunUV:[282/720,96/405],referenceHorizonVEstimated:162/405,assumedVFov:fov,fittedEyeHeightAboveHeroRoot:eyeHeight,cameraDistance:distance,carBounds,eye:c.position.toArray(),camera:c.matrixWorld.toArray(),sunWorld:sun.toArray(),sunUV:[(1+q[0])/2,(1-q[1])/2],sunElevationDegrees:Math.asin(sun.y)*180/Math.PI,simulatedHorizonV:(1-horizon.y)/2,bearing:yaw,pitch,wind:sky.state.wind,sky:sky.skyAsset,exposure:s.renderer.toneMappingExposure,output:s.renderer.outputColorSpace,toneMapping:s.renderer.toneMapping},image:s.renderer.domElement.toDataURL('image/png').split(',')[1]};
 });
 await writeFile(path.join(out,'sunset-aligned.png'),Buffer.from(data.image,'base64'));
 await writeFile(path.join(out,'sunset-aligned.json'),JSON.stringify(data.settings,null,2));
 console.log(data.settings.sunUV,data.settings.sunElevationDegrees,data.settings.simulatedHorizonV);
}finally{await browser.close()}
