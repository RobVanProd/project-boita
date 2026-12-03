import { shareGroundDraws } from './renderer/shared-ground-draws';
import { CabinSunVisibility } from './renderer/cabin-sun';
import { batchSettlementCasters } from './renderer/vehicle-shadows';
import { retainInstanceMatrixUploads } from './renderer/instance-matrix-uploads';
import { TrafficReflections } from './atmosphere/traffic-reflections';
import { isTransportView, TRANSPORT_VIEWS } from './renderer/transport-inspection';
import { loadCoastalIrradiance } from './atmosphere/irradiance';
import { reviewCameraPose } from './core/review-camera';
import { WindshieldReflections } from './atmosphere/windshield-reflections';
import { RoadsideReflections } from './atmosphere/roadside-reflections';
import './style.css';
import { Mesh, PerspectiveCamera, REVISION, Scene, Vector2, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRenderer, type RendererContext } from './renderer/renderer';
import { ImagePipeline, type RenderQuality } from './renderer/pipeline';
import { renderWithUnculledMeshes } from './renderer/launch-readiness';
import { getRenderProfile, selectInitialRenderProfile } from './renderer/render-profile';
import { createMooredSloop } from './water/moored-sloop';
import { createSeabirds } from './atmosphere/seabirds';
import { Atmosphere, WEATHER } from './atmosphere/environment';
import { layout } from './world/layout';
import { createTerrain } from './world/terrain';
import { createSettlement } from './world/settlement';
import { createPedestrians } from './world/pedestrians';
import { loadBrowserCityFleet } from './world/city-fleet';
import { createVehicles } from './world/vehicles';
import { prepareDriverScan } from './world/driver-scan';
import { prepareVehicleAsset } from './world/vehicle-asset';
import { createVegetation } from './vegetation';
import { prepareVergeAsset } from './vegetation/verge-scan';
import { prepareTreeAsset } from './vegetation/licensed-tree';
import { createWater } from './water';
import { awaitTextures, textureFailures, textureInventory } from './materials/textures';
import { FrameTelemetry } from './tools/telemetry';
import { classifyAdapter, exportSceneManifest, hardwareEligibility, validateAssets, validateObjectTree } from './tools/validation';
import { CAMERA_PRESETS } from './tools/presets';
import type { BiotaApi, BiotaDiagnostics } from './tools/contracts';
import type { PresetId, Weather, WorldSystem } from './core/types';
import { CoastalAmbience } from './core/ambience';
import { trackBoatCamera, windshieldCamera } from './core/camera-rigs';

declare const __BIOTA_CITY_FLEET__:boolean;
declare const __BIOTA_CITY_CLOSE__:boolean;
declare const __BIOTA_COMMIT__:string;
declare const __BIOTA_SOURCE_DIRTY__:boolean|null;
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T;
const query=new URLSearchParams(location.search);
const errors:string[]=[];
window.addEventListener('error',e=>errors.push(e.message));
window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const telemetry=new FrameTelemetry(36000);
const audio=new CoastalAmbience();
const scene=new Scene();scene.name='Tidewater Reach';
const camera=new PerspectiveCamera(49,innerWidth/innerHeight,0.1,3000);
let context:RendererContext;
let atmosphere:Atmosphere;
let pipeline:ImagePipeline;
let controls:OrbitControls;
let vehicles:ReturnType<typeof createVehicles>;
const systems:WorldSystem[]=[];
const initialProfile=selectInitialRenderProfile(query.get('quality'),{
  coarsePointer:matchMedia('(pointer: coarse)').matches,maxTouchPoints:navigator.maxTouchPoints,
  width:innerWidth,height:innerHeight,
});
const quality:RenderQuality=initialProfile.quality;
let diagnostic=query.get('diagnostic')==='1';
let preset:PresetId=(CAMERA_PRESETS.find(p=>p.id===query.get('preset'))?.id??'V3');
const requestedWeather=query.get('weather')??'sunset';
let weather:Weather=(Object.hasOwn(WEATHER,requestedWeather)?requestedWeather:'sunset') as Weather;
const initialTime=Number(query.get('time')??42);
let time=Number.isFinite(initialTime)?Math.max(0,initialTime):42;
let frozen=query.get('freeze')==='1';
let touring=false,routeTime=0,ready=false,renderFailed=false,lastNow=0,uiNow=0;
let geometryErrors:string[]=[],assetErrors:string[]=[];
let manualCamera=false;
const keys=new Set<string>();
const forward=new Vector3(),right=new Vector3(),move=new Vector3();
const description:Record<PresetId,string>={V0:'A road shaped by the shore. Follow the afternoon traffic.',V1:'A connected place, from the canopy to the service yard.',V2:'Small details. Changing light. The coast at walking height.',V3:'Salt air. Slow water. The last light on the coast.',V4:'Watch the seabed give way to deeper water.',V5:'Paint, glass, cloth and shade from inside the car.',V7:'Through the windshield on the coastal road.',V6:'One continuous route, from roadside to the open water.'};
let toastTimer=0;
function toast(message:string){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>$('toast').hidden=true,3200);}
function progress(message:string,percent:number){$('loading-status').textContent=message;$('loading-progress').style.width=`${percent}%`;}
const yieldFrame=()=>new Promise<void>(r=>requestAnimationFrame(()=>r()));

const preparedTourLighting = new Set<boolean>();
let preparedWetTourDonors = false;
let tourPreparation: Promise<void> | null = null;
function prepareTour(): Promise<void> | undefined {
  const night = weather === 'night';
  if (preset !== 'V6' || quality !== 'high' || context.backend !== 'webgpu') return;
  const warmSurfaces = !preparedTourLighting.has(night);
  const warmWetDonors = weather==='wet' && !preparedWetTourDonors;
  if (!warmSurfaces && !warmWetDonors) return;
  if (tourPreparation) return tourPreparation.then(() => prepareTour());
  // Shoreline, harbor and elevated views expose the scene's different material families.
  const aim = new Vector3();
  const sample = (seconds:number) => (lens:PerspectiveCamera) => {
    reviewCameraPose(seconds,lens.position,aim);
    lens.lookAt(aim);
  };
  const started = performance.now();
  api.ready = false;
  tourPreparation = (async () => {
    const views = warmSurfaces ? [sample(1.5),sample(19.5),sample(33.2),sample(44.9),sample(48)] : [sample(1.5)];
    pipeline.prepareCameraViews(views,{root:vehicles.group,warmSurfaces,warmWetDonors});
    await context.waitForSubmission();
    if(warmSurfaces) preparedTourLighting.add(night);
    if(warmWetDonors) preparedWetTourDonors=true;
    performance.measure('biota-tour-preparation',{start:started,end:performance.now()});
  })().finally(() => {
    tourPreparation = null;
    lastNow = 0;
    api.ready = ready && !renderFailed;
  });
  return tourPreparation;
}
function setPreset(id:PresetId,reset=true){
  const p=CAMERA_PRESETS.find(p=>p.id===id);if(!p)throw new Error(`Unknown camera preset ${id}`);
  preset=id;manualCamera=false;touring=id==='V6';routeTime=0;
  camera.position.fromArray(p.position);camera.fov=p.fov;camera.near=p.near;camera.far=p.far;camera.updateProjectionMatrix();
  controls.target.fromArray(p.target);camera.lookAt(controls.target);controls.update();
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>{const selected=b.dataset.view===id;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));});
  $('tour-button').classList.toggle('active',touring);$('tour-button').innerHTML=touring?'<span class="play-symbol">■</span> End tour':'<span class="play-symbol">▶</span> Take the tour';
  $('view-description').textContent=description[id];
  if(reset&&pipeline){pipeline.resetHistory();void prepareTour()?.catch(fail);}
}
let weatherRequest=0;
async function setWeather(value:Weather,instantWetness=false){
  if(!Object.hasOwn(WEATHER,value))throw new Error(`Unknown weather ${value}`);
  const request=++weatherRequest;ready=false;api.ready=false;weather=value;
  document.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(b=>b.classList.toggle('selected',b.dataset.weather===value));
  await atmosphere.setWeather(value);if(request!==weatherRequest)return;if(instantWetness)atmosphere.setWetnessImmediate();
  syncWeatherControls();
  pipeline?.resetHistory();if(!renderFailed){ready=true;api.ready=!tourPreparation;lastNow=0;await prepareTour();}
}
function syncWeatherControls(){
  document.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(b=>b.classList.toggle('selected',b.dataset.weather===weather));
  $('wind-value').textContent=atmosphere.state.wind.toFixed(1);$<HTMLInputElement>('wind').value=String(atmosphere.state.wind);
  $<HTMLInputElement>('exposure').value=String(context.renderer.toneMappingExposure);$('exposure-value').textContent=context.renderer.toneMappingExposure.toFixed(2);
}
function setFrozen(value:boolean){frozen=value;$('motion-toggle').textContent=frozen?'Resume':'Pause';$('motion-toggle').setAttribute('aria-pressed',String(frozen));}
function setHidden(value:boolean){$('interface').classList.toggle('is-hidden',value);$('show-ui').hidden=!value;}
function resize(){
  if(!context)return;
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  context.renderer.setSize(innerWidth,innerHeight);context.renderer.setPixelRatio(1);
}

function getDiagnostics(includeSamples=true):BiotaDiagnostics {
  const size=context?.renderer.getDrawingBufferSize(new Vector2())??new Vector2();
  const info=context?.renderer.info;
  return {
    ready:ready&&!tourPreparation,backend:context?.backend??'unavailable',adapter:context?.adapter??null,
    threeRevision:REVISION,commit:__BIOTA_COMMIT__,sourceDirty:__BIOTA_SOURCE_DIRTY__,browser:navigator.userAgent,
    features:context?.features??[],limits:context?.limits??{},
    outputResolution:{width:size.x,height:size.y},internalResolution:{width:size.x,height:size.y},
    preset,weather,seed:layout.seed,time,frozen,quality,qualitySelectionReason:initialProfile.reason,diagnostic,
    errors:[...errors],geometryErrors:[...geometryErrors],assetErrors:[...assetErrors,...textureFailures()],
    assets:[...systems.flatMap(s=>s.assets),...(atmosphere?[atmosphere.skyAsset]:[])],telemetry:telemetry.snapshot(includeSamples),
    fleetDetail:vehicles?.inspectFleetDetail() ?? [],
    estimatedResidentBytes:null,drawCalls:info?.render.drawCalls??null,renderPassCalls:info?.render.frameCalls??null,triangles:info?.render.triangles??null,
  };
}
const api:BiotaApi={ready:false,setPreset,setWeather:(w)=>{void setWeather(w,true).catch(fail);},setTime:(seconds)=>{if(!Number.isFinite(seconds)||seconds<0)throw new Error('Time must be a finite nonnegative number');time=seconds;atmosphere?.update(time,0);if(atmosphere)systems.forEach(s=>s.update(atmosphere.state));pipeline?.resetHistory();},freeze:setFrozen,getDiagnostics,resetTelemetry:()=>telemetry.reset(),capture:async()=>{systems.forEach(s=>s.update(atmosphere.state));pipeline.render();return $<HTMLCanvasElement>('world').toDataURL('image/png');}};
window.__BIOTA__=api;

function updateCamera(delta:number,elapsed=delta){
  if(preset==='V0'&&!manualCamera){const pose=vehicles.getChasePose(time);camera.position.copy(pose.position);controls.target.copy(pose.target);camera.lookAt(pose.target);if(camera.fov!==pose.fov){camera.fov=pose.fov;camera.updateProjectionMatrix();}}
  if(preset==='V7'&&!manualCamera){const hero=vehicles.getHeroPose(time),pose=windshieldCamera(hero.position,hero.heading);camera.position.copy(pose.position);controls.target.copy(pose.target);camera.lookAt(pose.target);}
  if(preset==='V5'&&!manualCamera){const pose=vehicles.getCabinPose(time);camera.position.copy(pose.position);controls.target.copy(pose.target);camera.lookAt(pose.target);}
  if((preset==='V3'||preset==='V4')&&!manualCamera){const p=CAMERA_PRESETS.find(p=>p.id===preset)!;const pose=trackBoatCamera(time,p.position,p.target);camera.position.copy(pose.position);controls.target.copy(pose.target);camera.lookAt(pose.target);}
  if(touring){
    if(!frozen)routeTime+=elapsed;
    const t=Math.min(routeTime/60,1);
    reviewCameraPose(routeTime,camera.position,controls.target);camera.lookAt(controls.target);
    if(t===1){touring=false;toast('Tour complete. Explore freely or choose another perspective.');$('tour-button').classList.remove('active');$('tour-button').innerHTML='<span class="play-symbol">▶</span> Take the tour';}
  }
  move.set(0,0,0);camera.getWorldDirection(forward);right.crossVectors(forward,camera.up).normalize();
  if(keys.has('w')||keys.has('arrowup'))move.add(forward);
  if(keys.has('s')||keys.has('arrowdown'))move.sub(forward);
  if(keys.has('d')||keys.has('arrowright'))move.add(right);
  if(keys.has('a')||keys.has('arrowleft'))move.sub(right);
  if(keys.has('e'))move.y+=1;if(keys.has('q'))move.y-=1;
  if(move.lengthSq()>0){manualCamera=true;touring=false;move.normalize().multiplyScalar(delta*(keys.has('shift')?45:12));camera.position.add(move);controls.target.add(move);}
  if(preset!=='V6'||manualCamera)controls.update();
}
function draw(now:number){
  if(!ready||renderFailed||tourPreparation)return;
  const rawDelta=lastNow?(now-lastNow)/1000:0;lastNow=now;
  const delta=Math.max(0,rawDelta);const started=performance.now();
  if(!frozen)time+=delta;
  atmosphere.update(time,frozen?0:delta);
  for(const system of systems)system.update(atmosphere.state);
  updateCamera(Math.min(delta,0.1),delta);
  audio.update(atmosphere.state,camera,vehicles.hero.position,layout,preset==='V5'&&!manualCamera);
  const updated=performance.now();
  try{pipeline.render();}catch(error){fail(error);return;}
  const submitted=performance.now();
  telemetry.recordFrame({timestampMs:now,cpuUpdateMs:updated-started,cpuSubmitMs:submitted-updated,gpuMs:null});
  if(now-uiNow>800){
    uiNow=now;const t=telemetry.recentSummary();
    $('frame-status').textContent=`${WEATHER[weather].name} · ${t.fps?.toFixed(0)??'–'} FPS`;
    if(!$('diagnostics').hidden){
      const a=context.adapter,size=context.renderer.getDrawingBufferSize(new Vector2()),info=context.renderer.info.render;
      $('diagnostics-text').textContent=[`Build       ${__BIOTA_COMMIT__.slice(0,12)}`,`Backend     ${context.backend.toUpperCase()} / ${classifyAdapter(a)}`,`Adapter     ${a?.description||[a?.vendor,a?.architecture].filter(Boolean).join(' ')||'Unavailable'}`,`Three.js    r${REVISION}`,`Output      ${size.x} × ${size.y}`,`Internal    ${size.x} × ${size.y}`,`Quality     ${quality} (${initialProfile.reason})`,`Recent p50  ${t.frameIntervalMs?.p50.toFixed(1)??'–'} ms`,`Recent p95  ${t.frameIntervalMs?.p95.toFixed(1)??'–'} ms`,`GPU timing  unavailable`,`Draw calls  ${info.drawCalls}    Triangles ${info.triangles.toLocaleString()}`,`Errors      ${errors.length+geometryErrors.length+assetErrors.length}`,`Time        ${time.toFixed(2)} s   Seed ${layout.seed}`,`Camera      ${camera.position.toArray().map(v=>v.toFixed(2)).join(', ')}`].join('\n');
      const eligibility=hardwareEligibility(context);
      $('validation-status').textContent=eligibility.eligible?'Hardware detected. The full benchmark and independent visual review are still required.':eligibility.reason;
    }
  }
}
function saveDownload(url:string,filename:string){const a=document.createElement('a');a.href=url;a.download=filename;a.click();}
function downloadDiagnostics(){
  const d=getDiagnostics(false);
  const report={...d,reportKind:'compact-device-diagnostics',
    viewport:{width:innerWidth,height:innerHeight,devicePixelRatio,coarsePointer:matchMedia('(pointer: coarse)').matches,maxTouchPoints:navigator.maxTouchPoints},
    camera:{position:camera.position.toArray(),target:controls?.target.toArray()??null,fov:camera.fov,near:camera.near,far:camera.far},
    renderSettings:{...getRenderProfile(quality),bloom:quality==='high'&&!diagnostic,toneMapping:'ACESFilmic',exposure:context?.renderer.toneMappingExposure??null,skyRadiance:atmosphere?.skyRadiance.value??null,wind:atmosphere?.state.wind??null,wetness:atmosphere?.state.wetness??null},
    telemetry:telemetry.recentSnapshot(),textures:textureInventory(),
    sceneManifest:exportSceneManifest(scene,{includeInstances:false}),hardwareGate:hardwareEligibility(d),
    limitation:'Compact device report: instance matrices and full-run raw timings omitted. Use the documented benchmark for complete acceptance evidence.',
  };
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  saveDownload(url,`BIOTA-diagnostics-${Date.now()}.json`);setTimeout(()=>URL.revokeObjectURL(url),10000);
  toast('Device report saved with recent frames and exact rendering errors.');
}
function reloadQuality(value:RenderQuality){
  // Recreate shadow nodes and their cached material shaders together. Changing
  // only the post graph would retain the previous profile's shadow workload.
  query.set('quality',value);query.set('preset',preset);query.set('weather',weather);
  query.set('time',String(time));query.set('freeze',frozen?'1':'0');
  location.search=query.toString();
}
function wireControls(){
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.addEventListener('click',()=>setPreset(b.dataset.view as PresetId)));
  document.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(b=>b.addEventListener('click',()=>{void setWeather(b.dataset.weather as Weather).catch(fail);}));
  const panel=(visible:boolean)=>{$('settings').hidden=!visible;$('settings-button').setAttribute('aria-expanded',String(visible));};
  $('settings-button').onclick=()=>panel($('settings').hidden);$('close-settings').onclick=()=>panel(false);
  $('motion-toggle').onclick=()=>setFrozen(!frozen);
  const diagnostics=(visible:boolean)=>{$('diagnostics').hidden=!visible;$('diagnostics-toggle').textContent=visible?'Hide':'Show';$('diagnostics-toggle').setAttribute('aria-expanded',String(visible));$('diagnostics-toggle').setAttribute('aria-pressed',String(visible));if(visible)panel(true);};
  $('diagnostics-toggle').onclick=()=>diagnostics($('diagnostics').hidden);
  $<HTMLInputElement>('wind').oninput=e=>{const value=Number((e.target as HTMLInputElement).value);atmosphere.state.wind=value;$('wind-value').textContent=value.toFixed(1);};
  $<HTMLInputElement>('exposure').oninput=e=>{context.renderer.toneMappingExposure=Number((e.target as HTMLInputElement).value);$('exposure-value').textContent=context.renderer.toneMappingExposure.toFixed(2);};
  $<HTMLSelectElement>('quality').value=quality;
  $<HTMLSelectElement>('quality').onchange=e=>reloadQuality((e.target as HTMLSelectElement).value as RenderQuality);
  $('render-profile').textContent=quality==='mobile'?'Mobile preview':quality==='inspection'?'Inspection preview':'Full quality';
  $('render-profile').title=initialProfile.reason==='compact-touch-default'?'Selected for a compact touch screen. Change in Environment.':'Change rendering quality in Environment.';
  $('tour-button').onclick=()=>{if(touring){touring=false;setPreset('V3');}else{setFrozen(false);setPreset('V6');}};
  $('capture-button').onclick=()=>{systems.forEach(s=>s.update(atmosphere.state));pipeline.render();saveDownload($<HTMLCanvasElement>('world').toDataURL('image/png'),`BIOTA-${preset}-${weather}.png`);toast('Scene image saved.');};
  $('evidence-button').onclick=downloadDiagnostics;
  $('sound-button').onclick=()=>{void audio.toggle().then(on=>{$('sound-button').classList.toggle('is-on',on);$('sound-button').setAttribute('aria-label',on?'Mute coastal ambience':'Enable coastal ambience');});};
  $('show-ui').onclick=()=>setHidden(false);
  $('hide-controls').onclick=()=>{panel(false);setHidden(true);};
  controls.addEventListener('start',()=>{manualCamera=true;touring=false;});
  window.addEventListener('keydown',e=>{
    if((e.target as HTMLElement).matches('input,select,textarea'))return;
    const key=e.key.toLowerCase();keys.add(key);
    if(['w','a','s','d','q','e','arrowup','arrowdown','arrowleft','arrowright',' '].includes(key))e.preventDefault();
    if(key==='h')setHidden(!$('interface').classList.contains('is-hidden'));
    if(key==='d'&&e.altKey){e.preventDefault();keys.delete(key);diagnostics($('diagnostics').hidden);}
    if(key===' ')setFrozen(!frozen);
    if(key==='escape')panel(false);
    if(/^[1-7]$/.test(key)){const order:PresetId[]=['V3','V0','V2','V1','V4','V5','V7'];setPreset(order[Number(key)-1]);}
  });
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>keys.clear());
  window.addEventListener('resize',resize);
  syncWeatherControls();setFrozen(frozen);setHidden(query.get('hideUI')==='1');
}
function fail(error:unknown){
  const message=error instanceof Error?error.message:String(error);if(!errors.includes(message))errors.push(message);console.error(error);
  ready=false;renderFailed=true;api.ready=false;context?.renderer.setAnimationLoop(null);
  $('loading').hidden=true;$('unsupported').hidden=false;$('unsupported-message').textContent=message;
  $('mobile-retry').hidden=context?.backend!=='webgpu'||quality==='mobile';
  if(query.get('compat')==='1'){$('compatibility-button').hidden=true;}
}
async function start(){
  progress('Connecting to the graphics adapter…',8);
  context=await createRenderer($<HTMLCanvasElement>('world'),query.get('compat')==='1',errors,query.get('gpuTiming')==='1');
  resize();controls=new OrbitControls(camera,context.renderer.domElement);controls.enableDamping=true;controls.dampingFactor=0.08;controls.maxDistance=450;controls.minDistance=0.5;controls.maxPolarAngle=Math.PI*0.497;controls.enablePan=true;
  setPreset(preset,false);progress('Shaping the terrain and coastline…',20);await yieldFrame();
  const terrain=createTerrain(layout);systems.push(terrain);scene.add(terrain.group);
  progress('Building the marina and coastal road…',35);await yieldFrame();
  const settlement=createSettlement(layout,query.get('wallShadow')!=='legacy');
  const [vehicleAsset,,cityFleet]=await Promise.all([prepareVehicleAsset(),prepareDriverScan(),
    __BIOTA_CITY_FLEET__?loadBrowserCityFleet(__BIOTA_CITY_CLOSE__):undefined]);
  if(vehicleAsset.state!=='ready')throw new Error(`The detailed hero vehicle could not load: ${vehicleAsset.error??'unknown asset error'}`);
  vehicles=createVehicles(layout,cityFleet,camera.position);
  const residents=createPedestrians(layout);
  systems.push(settlement,vehicles,residents);scene.add(settlement.group,vehicles.group,residents.group);
  progress('Growing the coastal canopy…',50);await yieldFrame();
  const [treeAsset,vergeAsset]=await Promise.all([prepareTreeAsset(),prepareVergeAsset()]);
  if(vergeAsset.state!=='ready')throw new Error('The verge grass could not load: '+vergeAsset.error);
  if(treeAsset.state!=='ready')throw new Error(`The detailed coastal trees could not load: ${treeAsset.error??'unknown asset error'}`);
  const plants=createVegetation(layout,terrain.group);systems.push(plants);scene.add(plants.group);
  terrain.setPlantCover(plants.deposits,plants.group);
  progress('Setting the sea in motion…',64);await yieldFrame();
  const water=createWater(layout,terrain.gradedTiles);systems.push(water);scene.add(water.group);
  const birds=createSeabirds(layout), sloop=createMooredSloop();systems.push(birds,sloop);scene.add(birds.group,sloop.group);
  const reflections=new RoadsideReflections(context.renderer,[terrain.group,settlement.group,plants.group],vehicles.group,query.get('reflections')==='legacy',query.get('specularAA')!=='legacy');
  const field=await loadCoastalIrradiance(query.get('skyVisibility')!=='legacy');
  if(query.get('probe')!=='off')field.bind(scene);
  atmosphere=new Atmosphere(scene,context.renderer,camera,getRenderProfile(quality),reflections,field,query.get('atmosphere')==='legacy');
  if(context.backend==='webgpu' && quality!=='mobile') atmosphere.csm.cabinSun = new CabinSunVisibility(vehicles.hero, atmosphere.sun, camera);
  progress('Loading surface detail and skylight…',75);await awaitTextures();
  // Freeze the requested cloud phase before capturing the reflection sky.
  let firstDrawStart=0, launchMeshes=0;
  await context.validateStartup(async()=>{
    atmosphere.update(time,0);await atmosphere.setWeather(weather);atmosphere.setWetnessImmediate();
    systems.forEach(s=>s.update(atmosphere.state));
    geometryErrors=validateObjectTree(scene);assetErrors=validateAssets([...systems.flatMap(s=>s.assets),atmosphere.skyAsset]);
    if(geometryErrors.length||assetErrors.length||textureFailures().length)throw new Error(`Scene validation failed: ${[...geometryErrors,...assetErrors,...textureFailures()].slice(0,4).join('; ')}`);
    progress('Compiling light, shadows and water…',88);await yieldFrame();
    const trafficReflections=context.backend==='webgpu'&&query.get('roadReflections')!=='off'
      ?new TrafficReflections(context.renderer,scene,settlement.group,vehicles.group,atmosphere,quality==='mobile'?.25:.5,query.get('roadReflections')==='refresh'):undefined;
    const heroPane=vehicles.group.getObjectByName('BodyWindshield');
    const windshieldMode=query.get('windshieldReflections')??(quality==='mobile'?'off':'rays');
    const windshieldReflections=context.backend==='webgpu' && heroPane instanceof Mesh && ['near','rays'].includes(windshieldMode)
      ? new WindshieldReflections(context.renderer,scene,heroPane,vehicles.group,[terrain.group,settlement.group,plants.group],atmosphere,windshieldMode==='rays') : undefined;
    if (context.backend === 'webgpu') {
      const releaseGroundDraws = shareGroundDraws(context.renderer, plants.group, plants.groundCells);
      const disposeVegetation = plants.dispose;
      plants.dispose = () => { releaseGroundDraws(); disposeVegetation?.(); };
    }
    batchSettlementCasters(settlement.group);
    if (context.backend === 'webgpu') retainInstanceMatrixUploads(context.renderer, plants.group);
    pipeline=new ImagePipeline(context.renderer,scene,camera,quality,diagnostic,atmosphere.skyProjection.value,field,query.get('screenGI')==='legacy'?'legacy':query.get('screenGI')==='off'?'off':'on',trafficReflections,windshieldReflections);
    // Compile during the first real pass. Precompiling the default framebuffer
    // caches single-output materials for the later normal/velocity attachments.
    const selector=$<HTMLSelectElement>('transport-view');
    for(const view of TRANSPORT_VIEWS){const o=document.createElement('option');o.value=view;o.textContent=view;selector.add(o);}
    const requested=query.get('buffer');
    if(isTransportView(requested)){pipeline.transportView=requested;selector.value=requested;}
    selector.onchange=()=>{pipeline.transportView=isTransportView(selector.value)?selector.value:null;pipeline.resetHistory();};
    wireControls();updateCamera(0);
    if(windshieldReflections?.rays && query.get('windshieldPreparation')!=='off'){
      await windshieldReflections.prepareForInteraction(camera,cityFleet?.detailGeometry()??[],context.waitForSubmission);
    }
    firstDrawStart=performance.now();
    launchMeshes=renderWithUnculledMeshes(water.launch,()=>pipeline.render(),()=>pipeline.resetHistory());
    if(query.get('transportFixture')==='1' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
      Object.assign(window,{__BIOTA_TRANSPORT__:{scene,renderer:context.renderer,camera,controls,atmosphere,pipeline,
        captureCompositeLinear:()=>pipeline.readComposite(),
        captureLinear:(view:unknown)=>{if(!isTransportView(view))throw Error('Unknown lighting view');return pipeline.readTransport(view);},
        field, trafficReflections, windshieldReflections, reflections, fleetDetail:vehicles.inspectFleetDetail, stopLoop:()=>context.renderer.setAnimationLoop(null), setWeather:(w:Weather)=>setWeather(w,true)}});
    }
  });
  performance.measure('biota-first-draw',{start:firstDrawStart,detail:{launchMeshes}});
  if (quality === 'high' && context.backend === 'webgpu' && preset !== 'V6') {
    // The first beauty draw establishes object state used by the following
    // cascaded shadow pass. Prepare that settled state before accepting input.
    const start = performance.now();
    let gullMeshes = 0;
    await yieldFrame();
    await context.validateStartup(() => {
      atmosphere.update(time, 0);
      for (const system of systems) system.update(atmosphere.state);
      updateCamera(0);
      // The eight seabirds share their wing and torso geometry and plumage.
      // A single bird prepares those variants even if the initial view faces inland.
      gullMeshes = renderWithUnculledMeshes(birds.group.children[0], () => pipeline.render(), () => pipeline.resetHistory());
    });
    performance.measure('biota-settled-draw', {start, detail: {gullMeshes}});
  }
  if(preset==='V6' && quality==='high' && context.backend==='webgpu'){
    progress('Preparing the coastal tour…',96);await yieldFrame();
    await prepareTour();pipeline.render();
  }
  const cls=classifyAdapter(context.adapter);
  $('backend-badge').textContent=context.backend==='webgpu'?'WEBGPU':'WEBGL PREVIEW';
  if(cls!=='hardware'||context.backend!=='webgpu'){$('preview-notice').hidden=false;$('preview-notice').textContent=`${context.backend==='webgl'?'Compatibility preview':cls==='software'?'Software rendering preview':'Unverified graphics adapter'} · hardware performance not validated`;}
  progress('Welcome to Tidewater Reach.',100);await yieldFrame();
  if(renderFailed)return;
  $('loading').hidden=true;ready=true;api.ready=true;telemetry.reset();context.renderer.setAnimationLoop(draw);
}
$('compatibility-button').onclick=()=>{query.set('compat','1');query.set('quality','inspection');location.search=query.toString();};
$('mobile-retry').onclick=()=>reloadQuality('mobile');
$('error-diagnostics').onclick=downloadDiagnostics;
document.addEventListener('biota:device-lost',e=>fail(new Error((e as CustomEvent).detail)));
document.addEventListener('biota:render-error',e=>fail(new Error((e as CustomEvent).detail)));
void start().catch(fail);
