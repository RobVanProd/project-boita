/** Freeze the real road poses and anatomical witnesses without drawing a frame. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { ImageData, loadImage } from '@napi-rs/canvas';
import { Matrix4, PerspectiveCamera, Raycaster, Texture, TextureLoader, Vector2, Vector3, WebGPUCoordinateSystem } from 'three';
import { CAMERA_PRESETS } from '../../../src/tools/presets.ts';
import { windshieldCamera } from '../../../src/core/camera-rigs.ts';
import { CITY_FLEET_ROOT, loadBrowserCityFleet } from '../../../src/world/city-fleet.ts';
import { WEATHER } from '../../../src/atmosphere/environment.ts';
import { buildHero, makeShell, sha } from './hero.mjs';
import { sampleWindowExits } from './exit-rays.mjs';
import { flagRigidBlockers, solidStreet } from './street-blockers.mjs';
import { createSettlement } from '../../../src/world/settlement.ts';
import { layout } from '../../../src/world/layout.ts';
import { trafficPoses } from './traffic-poses.mjs';
import { writePaneProbes } from './pane-probes.mjs';
import { spatialRigid } from './spatial-rigid.mjs';

const [out, privateDirectory, countText='0', nativeDir, donors, paneProbes] = process.argv.slice(2);
if (!out || !privateDirectory) throw Error('Supply output directory and installed City Sample fleet directory.');
const pathCount=Number(countText);
if(!Number.isInteger(pathCount)||pathCount<0) throw Error('Optional exit-path count must be a nonnegative integer.');
await mkdir(out,{recursive:true});
const width = 1920, height = 1080;
const fleetFiles = {};
// Use the production glTF/close-panel decoder. Only its local file and bitmap I/O change.
const originalFetch = globalThis.fetch;
globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => loadImage(Buffer.from(await blob.arrayBuffer()));
globalThis.fetch = async (url, options) => {
  if (typeof url !== 'string' || !url.startsWith(CITY_FLEET_ROOT)) return originalFetch(url, options);
  const filename = url.slice(CITY_FLEET_ROOT.length);
  if (!/^[\w.-]+$/.test(filename)) throw Error('Unexpected fleet path ' + filename);
  const bytes = await readFile(path.join(privateDirectory, filename));
  fleetFiles[filename] = sha(bytes);
  return new Response(bytes);
};
const city = await loadBrowserCityFleet(true);
if (Object.keys(fleetFiles).length !== 7) throw Error('Production fleet load incomplete.');
const eye = new Vector3();
const { hero, fleet, hashes } = await buildHero(city, eye);
// The control uses only explicitly opaque rigid triangles; their RGB textures never enter the integration.
// Masked/deformed/material-node coverage belongs to the independent full-street reference.
globalThis.ImageData=ImageData;
TextureLoader.prototype.load=function(){return new Texture();};
const settlement=createSettlement(layout);
const architecture=solidStreet([['settlement',settlement.group]]);
const packed = async filename => JSON.parse(gunzipSync(await readFile('docs/media/cabin-aperture/' + filename)));
const source = await packed('witnesses.json.gz');
const prior = await packed('paths-8192.json.gz');
const grip = sha((await readFile('src/world/driver-grip-overhand.json', 'utf8')).replaceAll('\r\n','\n'));
if (grip !== prior.gripHash) throw Error('Grip changed.');
const head = hero.getObjectByProperty('name', 'Lee Perry-Smith photographic skin');
const skies = JSON.parse(await readFile('assets/skies.json'));
const weather = {};
for (const key of ['noon', 'sunset', 'overcast']) {
  const w = WEATHER[key], record = skies[key], bytes = await readFile(record.path);
  if (sha(bytes) !== prior.skyFiles[key]) throw Error('Different sky ' + key);
  weather[key] = {skyFile:record.path.replace(/^public/,''), skySHA256: sha(bytes), sun: w.sun, sunIntensity: w.intensity,
    skyRadiance: w.skyRadiance, azimuthTurns: record.sunU - Math.atan2(w.sun[2], w.sun[0])/(2*Math.PI),
    exposure: w.exposure, wind: w.wind, wetness: w.wetness};
}
const field = await readFile('public/assets/lighting/coastal-irradiance.bin.gz');
const maxError = (a,b) => Math.max(...a.map((v,i) => Math.abs(v-b[i])));
const vec = p => new Vector3().fromArray(p);
const reference = {width, height, fleetFiles, heroAssets:hashes, grip, weather,
  fieldSHA256:sha(field), decodedFieldSHA256:sha(gunzipSync(field)), views:[]};
const localPoints = new Map();
function setup(time, id) {
  // A new tab starts with the standard panels. Replay its initial preset eye,
  // construction-time pose and first frozen draw before the tracking eye takes over.
  const preset=CAMERA_PRESETS.find(v=>v.id===id);
  city.updateDetail(new Vector3(1e5,1e5,1e5));
  eye.fromArray(preset.position);
  fleet.update({time:0,weather:'noon'});fleet.update({time,weather:'noon'});
  const pose = fleet.getHeroPose(time);
  const rig = id === 'V5' ? fleet.getCabinPose(time) : windshieldCamera(pose.position,pose.heading);
  eye.copy(rig.position);
  fleet.update({ time, weather:'noon' });
  fleet.group.updateMatrixWorld(true);
  hero.traverse(o => { if(o.isSkinnedMesh) o.skeleton.update(); });
  const {fov,near,far} = preset;
  const camera = new PerspectiveCamera(fov,width/height,near,far);
  camera.coordinateSystem=WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  camera.position.copy(eye); camera.lookAt(rig.target); camera.updateMatrixWorld(true);
  return {camera,rig,pose};
}
// Choose a second passage through the same station latitude in the opposite travel lane.
// Selection uses route poses alone and is frozen before any light is sampled.
const baseline = fleet.getHeroPose(42);
const holdouts = [];
for (let i=421;i<=1600;i++) {
  const time=i/10, pose=fleet.getHeroPose(time);
  if (Math.cos(pose.heading-baseline.heading)<-0.98)
    holdouts.push({time, latitudeError:Math.abs(pose.position.z-baseline.position.z)});
}
holdouts.sort((a,b)=>a.latitudeError-b.latitudeError||a.time-b.time);
if (!holdouts.length || holdouts[0].latitudeError>1) throw Error('No opposing station heading.');
const heldTime=holdouts[0].time;
for (const time of [42, heldTime]) for (const id of ['V5','V7']) {
  const {camera, rig, pose}=setup(time,id);
  if(donors && donors!=='-' && id==='V5')await trafficPoses(out,donors,fleet.group,time);
  if(paneProbes?.startsWith('spatial=') && id==='V5')await spatialRigid(paneProbes.slice(8),fleet,architecture,time);
  if(paneProbes==='pane-probes' && id==='V5')await writePaneProbes(out,hero,fleet.group,architecture,time);
  const skin = makeShell(hero,o => o.material?.name === head.name);
  const full = makeShell(hero,() => true);
  const glass = makeShell(hero,() => true,true);
  const witnesses = source.views[id], anatomical = prior.views[id].accepted;
  if (time===42) {
    if (maxError(camera.matrixWorld.elements,witnesses.camera)>1e-7 ||
        maxError(camera.projectionMatrix.elements,witnesses.lens)>1e-7 ||
        maxError(head.matrixWorld.elements,witnesses.headMatrix)>1e-7 ||
        full.fingerprint!==prior.shellSha)
      throw Error('Registration mismatch '+JSON.stringify({id,
        eye:maxError(camera.matrixWorld.elements,witnesses.camera),
        lens:maxError(camera.projectionMatrix.elements,witnesses.lens),
        head:maxError(head.matrixWorld.elements,witnesses.headMatrix),
        shell:[full.fingerprint,prior.shellSha]}));
  }
  const rc = new Raycaster();
  const rows=[];
  const native=nativeDir?JSON.parse(await readFile(path.join(nativeDir,id+'-'+time+'-noon.json'),'utf8')):null;
  if(native&&(maxError(native.camera,camera.matrixWorld.elements)>1e-7||
    maxError(native.lens,camera.projectionMatrix.elements)>1e-7||native.label!==id+'-'+time+'-noon'))
    throw Error('Unregistered native normals for '+id);
  for (const [i,w] of anatomical.entries()) {
    const key=id+'/'+i;
    if (time===42) localPoints.set(key, head.worldToLocal(vec(w.position)));
    const at=head.localToWorld(localPoints.get(key).clone());
    const uv=at.clone().project(camera);
    const x=(uv.x+1)*width/2-.5, y=(1-uv.y)*height/2-.5;
    if (time===42 && Math.hypot(x-w.x,y-w.y)>.02) throw Error('Receiver reprojection error '+key);
    rc.setFromCamera(new Vector2(uv.x,uv.y),camera);
    const h=skin.hit(rc.ray.origin,rc.ray.direction);
    const block=full.hit(rc.ray.origin,rc.ray.direction);
    const skinError=h?h.point.distanceTo(at):null;
    const projected=x>=0&&x<width&&y>=0&&y<height;
    const visible=projected&&skinError!==null&&skinError<.001&&
      (!block||block.distance>=h.distance-.001);
    if (!visible&&time===42) throw Error('Registered receiver hidden '+key);
    const priorHeadInverse=new Matrix4().fromArray(witnesses.headMatrix).invert();
    const nominalNormal=vec(w.normal).transformDirection(priorHeadInverse).transformDirection(head.matrixWorld);
    let traceNormal=nominalNormal, traceWorld=at, traceHit=h, pixelDisplacementMetres=0;
    if(native){
      const sx=Math.round(x),sy=Math.round(y),n=native.samples.normals.find(row=>row.index===i);
      if(!n||n.x!==sx||n.y!==sy||n.rgba[3]<.99)throw Error('Native sample identity mismatch.');
      rc.setFromCamera(new Vector2((sx+.5)*2/width-1,1-(sy+.5)*2/height),camera);
      traceHit=skin.hit(rc.ray.origin,rc.ray.direction);
      const opaque=full.hit(rc.ray.origin,rc.ray.direction);
      if(!traceHit||!opaque||opaque.distance<traceHit.distance-.001) throw Error('Rounded pixel is occluded.');
      traceWorld=traceHit.point;
      pixelDisplacementMetres=traceWorld.distanceTo(at);
      if(pixelDisplacementMetres>.002)throw Error('Rounded pixel moved more than 2 mm from registered skin.');
      traceNormal=vec(n.rgba).normalize();
    }
    const geometric=traceHit?.face.normal.clone();
    if(geometric?.dot(rc.ray.direction)>0)geometric.negate();
    rows.push({index:i, region:w.group, pixel:[x,y], headLocal:localPoints.get(key).toArray(),
      world:traceWorld.toArray(), anatomicalWorld:at.toArray(), visible, skinError, sourcePixel:[w.x,w.y],
      nominalNormal:nominalNormal.toArray(), traceNormal:traceNormal.toArray(), pixelDisplacementMetres,
      geometricNormal:geometric?.toArray()??null,
      firstOpaque:block?full.materialAt(block):null});
  }
  const fleetActors=fleet.group.children.filter(o=>o.userData.cityVehicleId).map(o=>({
    slot:o.userData.fleetSlot,model:o.userData.cityVehicleId,world:o.matrixWorld.toArray()}));
  let exits;
  if(pathCount){
    if(rows.some(w=>!w.visible))throw Error('Re-register occluded holdouts before sampling.');
    const traced=sampleWindowExits(full,glass,rows,pathCount);
    const filename=id+'-'+time+'-exit-rays.f32.gz';
    await writeFile(path.join(out,filename),gzipSync(traced.data));
    const traffic=solidStreet(fleet.group.children.filter(o=>o.userData.cityVehicleId).map(o=>['fleet',o]));
    const flags=flagRigidBlockers(traced.data,architecture,traffic);
    const flagsName=id+'-'+time+'-rigid-u8.gz';
    await writeFile(path.join(out,flagsName),gzipSync(flags));
    exits={filename,rawSHA256:sha(traced.data),rows:traced.data.length/48,stride:12,format:'little-endian float32: origin XYZ, direction XYZ, diffuse throughput RGB, receiver index, diffuse events, glass events',summary:traced.summary,
      rigidFlags:{filename:flagsName,rawSHA256:sha(flags),settlementInstances:architecture.meshInstances,
        fleetInstances:traffic.meshInstances,bits:'upward direct paths only: 1 opaque rigid settlement, 2 opaque rigid private fleet'}};
  }
  reference.views.push({id,time,role:time===42?'registered':'opposing route holdout',heading:pose.heading,
    eye:camera.position.toArray(),target:rig.target.toArray(),camera:camera.matrixWorld.toArray(),
    lens:camera.projectionMatrix.toArray(),hero:hero.matrixWorld.toArray(),head:head.matrixWorld.toArray(),
    shellSHA256:full.fingerprint,glassSHA256:glass.fingerprint,skinSHA256:skin.fingerprint,
    fleetActors,fleetDetail:fleet.inspectFleetDetail(),receivers:rows,exits,
    traceNormalSource:native?{nativeFrameSHA256:native.frameSHA256,bundle:native.bundle}:'Original shading normal in the posed head frame'});
  console.log(id,time,rows.filter(w=>w.visible).length+'/'+rows.length,pose.position.toArray(),pose.heading);
}
await writeFile(path.join(out,'street-registration.json'), JSON.stringify(reference,null,2)+'\n');
