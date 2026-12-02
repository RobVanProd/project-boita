/** Native station counters and browser cadence control. Use a separate Chrome process for each run. */
import {chromium} from 'playwright';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import path from 'node:path';
import {installSubmissionAudit} from './submission-instrument.mjs';

const [base,out,mode='trace',presentation='headless',variant='ordinary']=process.argv.slice(2);
if (!['ordinary','stills','prepare-launch','prepare-control','first-playable','first-default'].includes(variant)) throw Error('Unknown trial option');
if(!['trace','pace','still'].includes(mode)||!['foreground','headless'].includes(presentation)||!out) {
  throw Error('Usage: node bench/transport/submission-study.mjs URL OUTPUT trace|pace|still foreground|headless');
}
const firstUse = variant === 'first-playable' || variant === 'first-default';
const url=new URL(base);
if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Native loopback preview required');
url.searchParams.set('transportFixture','1');
for(const [k,v] of Object.entries({time:42,freeze:1,preset:'V2',weather:'wet',quality:'high',hideUI:1}))url.searchParams.set(k,v);
const raw=await readFile(new URL('./station-replay.json',import.meta.url));
const recipe=JSON.parse(raw);
const browser=await chromium.launch({channel:'chrome',headless:presentation==='headless',args:presentation==='foreground'?['--start-maximized']:[]});
const digest=s=>createHash('sha256').update(s).digest('hex');
await mkdir(out,{recursive:true});
try{
  const page=await browser.newPage({viewport:{width:recipe.width,height:recipe.height},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('net::ERR_'))errors.push(m.text())});
  await page.bringToFront();
  const cadence=async ()=>page.evaluate(async ()=>{
    const frames=[];let previous=await new Promise(requestAnimationFrame);
    for(let i=0;i<90;i++){const stamp=await new Promise(requestAnimationFrame);frames.push(stamp-previous);previous=stamp;}
    return {frames,visibility:document.visibilityState,focus:document.hasFocus(),width:innerWidth,height:innerHeight,screen:[screen.width,screen.height],dpr:devicePixelRatio};
  });
  const idle=await cadence();
  if (firstUse) {
    if (mode === 'still' || presentation !== 'foreground') throw Error('First use requires a fresh foreground run');
    await page.addInitScript(() => {
      window.__stationFocusChanges = [];
      const record = event => {
        if (Number.isFinite(window.__stationReadyAt)) {
          window.__stationFocusChanges.push({event: event.type, time: performance.now()});
        }
      };
      window.addEventListener('blur', record);
      document.addEventListener('visibilitychange', record);
      const observer = new MutationObserver(() => {
        if (!window.__BIOTA__?.ready || !document.getElementById('loading')?.hidden) return;
        window.__BIOTA_TRANSPORT__.stopLoop();
        window.__stationReadyAt = performance.now();
        observer.disconnect();
      });
      observer.observe(document, {subtree:true, childList:true, attributes:true, attributeFilter:['hidden']});
    });
  }
  await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.bringToFront();
  await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
  const settings=await page.evaluate(({r,defaultView})=>{
    const a=window.__BIOTA__,s=window.__BIOTA_TRANSPORT__;
    if(!s || !a.ready)throw Error('Native transport fixture unavailable');
    s.stopLoop();
    if (!defaultView) {
      s.camera.fov=r.fov;s.camera.near=r.near;s.camera.far=r.far;s.camera.updateProjectionMatrix();
    }
    const firstCamera={world:s.camera.matrixWorld.toArray(),projection:s.camera.projectionMatrix.toArray()};
    let sample=0;const pipeline=s.pipeline,reset=pipeline.resetHistory,gi=pipeline.screenLight,update=gi.updateBefore;
    gi.updateBefore=function(frame){const f=Object.create(frame);f.frameId=sample;return update.call(this,f)};
    pipeline.temporal._jitterIndex=0;pipeline.resetHistory();
    const fleet=s.scene.getObjectByName('Coastal traffic and parked vehicles'),vehicles=fleet.children.filter(o=>o.userData.cityVehicleId);
    window.__submissionStep=i=>{
      const t=Math.max(0,(i-r.stationaryFrames+1)/(r.frames-r.stationaryFrames)),u=t*t*(3-2*t);
      const lerp=(a,b)=>a.map((v,j)=>v+(b[j]-v)*u);
      const start=performance.now(),p=s.camera;
      if (!defaultView) {p.position.fromArray(lerp(r.eyeStart,r.eyeEnd));p.lookAt(...lerp(r.targetStart,r.targetEnd));p.updateMatrixWorld(true);}
      pipeline.resetHistory=()=>{};try{a.setTime(r.startTime+i/r.fps)}finally{pipeline.resetHistory=reset}
      const updated=performance.now();pipeline.render();const end=performance.now();sample++;
      return {update:updated-start,submit:end-updated,start,end};
    };
    window.__submissionState=()=>({eye:s.camera.matrixWorld.toArray(),vehicles:vehicles.map(o=>[o.position.toArray(),o.quaternion.toArray()]),detail:s.fleetDetail?.()});
    const d=a.getDiagnostics(false);
    const preparationMeasure=name=>{
      const entry=performance.getEntriesByName(name)[0];
      return entry?{startMs:entry.startTime,ms:entry.duration,...entry.detail}:null;
    };
    return {adapter:d.adapter,backend:d.backend,commit:d.commit,detail:s.fleetDetail?.(),viewport:[innerWidth,innerHeight],focus:document.hasFocus(),visibility:document.visibilityState,browser:navigator.userAgent,
      firstCamera,firstPlayableReadyAt:window.__stationReadyAt??null,profile:d.quality,internalResolution:d.internalResolution,sourceDirty:d.sourceDirty,
      firstDraw:preparationMeasure('biota-first-draw'),settledDraw:preparationMeasure('biota-settled-draw'),
      windshieldPreparation:preparationMeasure('biota-windshield-preparation')};
  },{r:recipe,defaultView:variant==='first-default'});
  if(settings.backend!=='webgpu'||/swiftshader|llvmpipe|software|warp/i.test(JSON.stringify(settings.adapter)))throw Error('Hardware WebGPU required');
  if (!settings.detail?.some(car=>car.panels.some(panel=>panel.variant==='close'))
      || !settings.detail?.some(car=>car.panels.some(panel=>panel.variant==='standard'))) {
    throw Error('The station needs the production near pickup and its separate standard-detail counterpart.');
  }
  if (settings.viewport[0]!==recipe.width || settings.viewport[1]!==recipe.height ||
      settings.visibility!=='visible' || (presentation==='foreground' && !settings.focus)) {
    throw Error('Unexpected presentation conditions: '+JSON.stringify(settings));
  }
  const src=await page.locator('script[src]').first().getAttribute('src');
  const bundle=digest(await (await page.request.get(new URL(src,url).href)).body());
  const preparation=variant.startsWith('prepare-')?await page.evaluate(async includeLaunch=>{
    const s=window.__BIOTA_TRANSPORT__,launch=s.scene.getObjectByName('BIOTA 6 metre coastal launch');
    if(!launch)throw Error('Launch unavailable');
    const culled=[];
    launch.traverseVisible(o=>{if(includeLaunch && o.isMesh && o.frustumCulled){culled.push(o);o.frustumCulled=false;}});
    if(includeLaunch && !culled.length)throw Error('Launch has no culled meshes');
    const start=performance.now();
    try {window.__submissionStep(0); await s.renderer.backend.device.queue.onSubmittedWorkDone();}
    finally {for(const o of culled)o.frustumCulled=true;}
    return {ms:performance.now()-start,parts:culled.length};
  },variant==='prepare-launch'):null;
  if (firstUse) {
    if (!Number.isFinite(settings.firstPlayableReadyAt)) throw Error('Missed first interactive station state');
  } else {
    await page.evaluate(async()=>{for(let i=0;i<64;i++){await new Promise(requestAnimationFrame);window.__submissionStep(0)}});
  }
  const cdp=await page.context().newCDPSession(page);
  if(mode==='trace'){
    await page.evaluate(installSubmissionAudit);
    await cdp.send('Tracing.start',{categories:'blink.user_timing,v8,devtools.timeline,disabled-by-default-v8.gc',transferMode:'ReturnAsStream'});
  }
  const report=await page.evaluate(async({r,mode,variant})=>{
    const frames=[],witnesses=[],photos={},observerRows=[],queueCompletions=[],pending=[];
    let firstRenderedCamera;
    const observer=mode==='trace'?new PerformanceObserver(list=>{for(const e of list.getEntries())observerRows.push({type:e.entryType,start:e.startTime,ms:e.duration})}):null;
    observer?.observe({entryTypes:['longtask','long-animation-frame']});
    for(let run=0;run<(mode==='pace'?4:1);run++){
      if(run){window.__BIOTA_TRANSPORT__.pipeline.resetHistory();for(let i=0;i<16;i++){await new Promise(requestAnimationFrame);window.__submissionStep(0)}}
      const route=mode==='still'?[0,44,83,119]:Array.from({length:r.frames},(_,i)=>i);
      let prev;
      for(const i of route){
        if(mode==='still'){
          window.__BIOTA_TRANSPORT__.pipeline.resetHistory();window.__BIOTA_TRANSPORT__.pipeline.temporal._jitterIndex=0;
          for(let n=0;n<64;n++){await new Promise(requestAnimationFrame);window.__submissionStep(i)}
        }
        const wall=await new Promise(requestAnimationFrame);
        if(mode==='trace'){performance.mark('station-frame-'+i);window.__submissionAudit.begin(i);}
        const state=window.__submissionStep(i);
        if (run===0 && i===0) {
          const camera=window.__BIOTA_TRANSPORT__.camera;
          firstRenderedCamera={world:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray(),fov:camera.fov};
        }
        if(mode==='trace' && variant.startsWith('first-') && i<8){
          const queuedAt=performance.now();
          pending.push(window.__BIOTA_TRANSPORT__.renderer.backend.device.queue.onSubmittedWorkDone().then(()=>{
            queueCompletions.push({frame:i,queuedAt,completedAt:performance.now()});
          }));
        }
        const counts=mode==='trace'?window.__submissionAudit.end():null;
        frames.push({run,frame:i,raf:wall,interval:prev===undefined?null:wall-prev,...state,...(counts?{counts}:{})});prev=wall;
        witnesses.push(window.__submissionState());
        if(mode==='still') photos[i]=window.__BIOTA_TRANSPORT__.renderer.domElement.toDataURL('image/png').split(',')[1];
      }
    }
    await new Promise(requestAnimationFrame);
    observer?.disconnect();
    await Promise.all(pending);
    if(variant==='stills'){
      for(const i of [0,44,83,119]){
        window.__BIOTA_TRANSPORT__.pipeline.resetHistory();
        window.__BIOTA_TRANSPORT__.pipeline.temporal._jitterIndex=0;
        for(let n=0;n<64;n++){await new Promise(requestAnimationFrame);window.__submissionStep(i)}
        photos[i]=window.__BIOTA_TRANSPORT__.renderer.domElement.toDataURL('image/png').split(',')[1];
      }
    }
    return {frames,witnesses,photos,firstRenderedCamera,long:observerRows,queueCompletions,audit:window.__submissionAudit?.finish(),
      focused:document.hasFocus(),visibility:document.visibilityState,focusChanges:window.__stationFocusChanges??[]};
  },{r:recipe,mode,variant});
  if(mode==='trace'){
    const completed=once(cdp,'Tracing.tracingComplete');await cdp.send('Tracing.end');const [{stream}]=await completed;
    let trace='';for(;;){const x=await cdp.send('IO.read',{handle:stream});trace+=x.data;if(x.eof)break;}
    await cdp.send('IO.close',{handle:stream});
    const events=JSON.parse(trace).traceEvents;
    const marks=events.filter(e=>e.name?.startsWith('station-frame-')&&typeof e.ts==='number');
    const byName=new Map(marks.map(m=>[m.name,m]));const first=byName.get('station-frame-0'),last=byName.get('station-frame-119');if(!first||!last)throw Error('Missing Chrome trace marks');
    const gc=events.filter(e=>e.pid===first.pid&&e.tid===first.tid&&e.ts>=first.ts&&e.ts<=last.ts+100000&&e.ph==='X'&&/MinorGC|MajorGC|V8\.GC_SCAVENGER|V8\.GC_MARK_COMPACTOR/.test(e.name));
    report.gc=gc.map(e=>({frame:marks.filter(m=>m.ts<=e.ts).at(-1)?.name,us:e.dur,name:e.name}));
    if(variant==='first-playable'){
      // Exercise the actual moving region after timing. Compare the conservative
      // cache with a fresh exact-region query, including every instance transform.
      report.sceneryChecks=await page.evaluate(()=>{
        const rays=window.__BIOTA_TRANSPORT__.windshieldReflections?.rays;
        if(!rays)return [];
        const collect=rays.collectStatic, checks=[];
        let sample;
        const identity=p=>JSON.stringify([p.part.source.id,p.matrix.elements]);
        rays.collectStatic=function(region,selected,...rest){
          const first=selected.length;
          collect.call(this,region,selected,...rest);
          const direct=[];this.findScenery(region,direct);
          const expected=direct.filter(p=>p.part.proxy.visible&&!p.part.ancestors?.some(o=>!o.visible)).map(identity).sort();
          const actual=selected.slice(first).map(identity).sort();
          checks.push({sample,members:actual.length,expected:expected.length,matched:expected.length===actual.length && expected.every((id,i)=>id===actual[i])});
        };
        try{for(const i of [71,74,81,86,90]){sample=i;window.__submissionStep(i);}}
        finally{rays.collectStatic=collect;}
        return checks;
      });
    }
  }
  if (firstUse && (!report.focused || report.visibility !== 'visible' ||
      report.focusChanges.length || settings.profile !== 'high' || settings.internalResolution.width !== recipe.width ||
      settings.internalResolution.height !== recipe.height || settings.sourceDirty !== false)) {
    throw Error('The continuous station acceptance needs a focused clean native high-profile build');
  }
  const {photos,witnesses,...results}=report;
  for(const [frame,png] of Object.entries(photos))await writeFile(path.join(out,'frame-'+frame+'.png'),Buffer.from(png,'base64'));
  if(errors.length)throw Error(errors.join('\n'));
  await writeFile(path.join(out,mode+'-'+presentation+'.json'),JSON.stringify({mode,presentation,variant,preparation,bundle,recipe:digest(raw),settings,idle,...results,witnesses:witnesses.map(v=>digest(JSON.stringify(v)))})+'\n');
  console.log(presentation,mode,bundle,settings.adapter,results.frames.length);
}finally{await browser.close()}
