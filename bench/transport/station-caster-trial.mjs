import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import {classifyLateCasters} from './station-caster-programs.mjs';
import {installTerrainPrewarm} from './startup-beauty/terrain-prewarm.mjs';
import {installWindshieldYield,resolveWindshieldYield} from './startup-beauty/windshield-yield.mjs';
import {registerInstanceAliases,aliasSpec,installInstanceAliases} from './station-instance-alias.mjs';
import {installStationDepthReadback} from './station-shadow-depth.mjs';

const source = 'd1c0706a343cef6be82ef2d7657b63ebb564c213';
const bundle = 'bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b';
const baselineRecorder = '4b497d5b223f66277239bbb50503422982f159c7';
const here = new URL('.',import.meta.url);
const literal = rel=>JSON.stringify(new URL(rel,here).href);

/** Reuse the original registered route from Git without editing a user's recorder. */
export function stationCasterRunner(original,options={source,bundle}) {
  function replaceOnce(a,b) {
    if (original.split(a).length!==2) throw Error('Station recorder source anchor changed: '+a);
    original=original.replace(a,b);
  }
  replaceOnce("from './submission-instrument.mjs'",'from '+literal('submission-instrument.mjs'));
  replaceOnce("new URL('./station-replay.json',import.meta.url)",'new URL('+literal('station-replay.json')+')');
  const scripts=[];
  const beforeInstruments=options.alias?'('+installInstanceAliases.toString()+')('+JSON.stringify(options.alias)+','+!!options.active+');':'';
  if (options.alias || options.depthOnly) scripts.push('('+installStationDepthReadback.toString()+')();');
  if (options.location) scripts.push('('+installWindshieldYield.toString()+')('+JSON.stringify(options.location)+');');
  if (options.replay) scripts.push('('+installTerrainPrewarm.toString()+')('+JSON.stringify(options.replay)+',true);');
  replaceOnce('  await page.goto(url.href',`  await page.addInitScript({content:
    ${JSON.stringify(beforeInstruments)}+'(' + installPipelineIdentities.toString() + ')();(' + installStationCasterPrograms.toString() + ')(${!!options.exportSources});' + ${JSON.stringify(scripts.join('\n'))}});
  await page.goto(url.href`);
  replaceOnce('    window.__submissionStep=i=>{','    window.__submissionStep=i=>{\n      window.__stationCasterPrograms.enter(i);');
  if (options.alias || options.depthOnly) replaceOnce('        witnesses.push(window.__submissionState());',
    '        witnesses.push(window.__submissionState()); await window.__readStationShadowDepth(i);');
  replaceOnce('    await new Promise(requestAnimationFrame);\n    observer?.disconnect();',`    window.__casterResult=await window.__stationCasterPrograms.finish();
    if(window.__terrainPrewarmReceipt) window.__casterResult.prewarm=await window.__terrainPrewarmReceipt();
    window.__casterResult.windshieldYield=window.__windshieldGeometryYield;
    if(window.__stationAliasReceipt) window.__casterResult.alias=window.__stationAliasReceipt;
    if(window.__stationDepthRows) window.__casterResult.depth=window.__stationDepthRows;
    await new Promise(requestAnimationFrame);
    observer?.disconnect();`);
  replaceOnce('  if(errors.length)throw Error',`  if (bundle!==${JSON.stringify(options.bundle)} || settings.commit!==${JSON.stringify(options.source)})
    throw Error('Unexpected station production source or compiled bytes');
  await writeFile(path.join(out,'caster-programs.json'),JSON.stringify(await page.evaluate(()=>window.__casterResult)));
  if(errors.length)throw Error`);
  return 'import {installPipelineIdentities} from '+literal('startup-beauty/cache-identity.mjs')+
    ';\nimport {installStationCasterPrograms} from '+literal('station-caster-programs.mjs')+';\n'+original;
}

export function selectReplay(sourceRecord,programs,identity) {
  if (sourceRecord.source!==identity.source || sourceRecord.bundle!==identity.bundle || sourceRecord.matchedPoses!==120)
    throw Error('Replay source identity differs');
  const expected=[
    ['Sea grape: leaves','street 0',1],['Rooted roadside turf','cabin',113],
    ['Coastal live oak: leaves','cabin',113],['Coastal live oak: wood','cabin',113],
  ];
  if (sourceRecord.rows.length!==expected.length) throw Error('Unexpected number of late shadow programs');
  const hash=s=>createHash('sha256').update(s).digest('hex');
  const ordered=v=>Array.isArray(v)?v.map(ordered):v && typeof v==='object'
    ?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,ordered(v[k])])):v;
  const digest=v=>hash(JSON.stringify(ordered(v)));
  return sourceRecord.rows.map((row,i)=>{
    const {request:r,firstDraw}=row,[name,pass,pose]=expected[i];
    if (firstDraw?.firstCaster?.name!==name || firstDraw.firstCaster.pass!==pass || firstDraw.firstPose!==pose ||
      row.earlierIdenticalRequests.length) throw Error('Registered first-use draw differs');
    const recipe=programs.recipes?.find(x=>x.descriptor===r.descriptor);
    if (!recipe) throw Error('Missing complete vertex source and layout');
    const descriptor=digest({layoutHash:digest(recipe.layout),vertex:hash(recipe.v.source),
      fragment:recipe.f?hash(recipe.f.source):null,stageOptions:digest({vertex:recipe.v.options,fragment:recipe.f?.options??null}),
      fixedHash:digest(recipe.fixed)});
    if (descriptor!==r.descriptor) throw Error('Replay dictionary fingerprint differs');
    return recipe;
  });
}

async function run() {
  const [url,output,mode,buildSource,buildBundle,sourceFolder]=process.argv.slice(2);
  if (!output || !url) throw Error('Usage: node bench/transport/station-caster-trial.mjs URL OUTPUT');
  const options={source,bundle};
  if (mode) {
    if (!['sources','replay','alias-control','alias-test','builder-depth'].includes(mode) || !/^[a-f0-9]{40}$/.test(buildSource??'') || !/^[a-f0-9]{64}$/.test(buildBundle??''))
      throw Error('Pass sources|replay|alias-control|alias-test|builder-depth SOURCE_SHA BUNDLE_SHA [VERIFIED_SOURCE_OUTPUT]');
    Object.assign(options,{source:buildSource,bundle:buildBundle,exportSources:mode==='sources'});
    options.depthOnly=mode==='builder-depth';
    options.location=await resolveWindshieldYield(url,buildBundle);
    if (mode==='replay') {
      const load=async file=>JSON.parse(await readFile(path.join(sourceFolder,file)));
      options.replay=selectReplay(await load('caster-findings.json'),await load('caster-programs.json'),options);
    }
    if (mode.startsWith('alias-')) {
      const load=async file=>JSON.parse(await readFile(path.join(sourceFolder,file)));
      const findings=await load('caster-findings.json'),raw=await load('caster-programs.json');
      selectReplay(findings,raw,options);
      options.alias=aliasSpec(registerInstanceAliases(findings.rows,raw));
      options.active=mode==='alias-test';
    }
  }
  const repo=fileURLToPath(new URL('../../',here));
  const supplied=execFileSync('git',['cat-file','blob',baselineRecorder],{cwd:repo,encoding:'utf8'});
  const tempBase=path.join(repo,'bench','results','station-caster-runner');
  await mkdir(tempBase,{recursive:true});
  const file=path.join(await mkdtemp(path.join(tempBase,'capture-')),'runner.mjs');
  await writeFile(file,stationCasterRunner(supplied.replaceAll('\r\n','\n'),options));
  process.argv=[process.argv[0],file,url,output,'trace','foreground','first-playable'];
  await import(pathToFileURL(file).href);
  const raw=JSON.parse(await readFile(path.join(output,'caster-programs.json')));
  const actual=JSON.parse(await readFile(path.join(output,'trace-foreground.json')));
  const baseline=JSON.parse(gunzipSync(await readFile(new URL('../../docs/media/coastal-d1c0706/station-first-playable.json.gz',here))));
  const expected=baseline.witnesses.slice(0,120);
  if (expected.length!==120 || actual.witnesses.length!==120 || expected.some((h,i)=>actual.witnesses[i]!==h))
    throw Error('Registered camera/traffic/detail witnesses differ');
  const rows=classifyLateCasters(raw);
  const findings={source:options.source,bundle:options.bundle,matchedPoses:120,rows};
  if (mode && !raw.windshieldYield?.yields?.length) throw Error('Missing verified windshield preparation boundary');
  if (mode==='sources') selectReplay(findings,raw,options);
  if (mode==='builder-depth') {
    if (raw.alias || raw.prewarm || options.alias || options.replay) throw Error('Observer contains a shader substitution');
    const archive=async file=>JSON.parse(gunzipSync(await readFile(new URL(
      '../../docs/media/coastal-d1c0706/station-casters/alias-control-'+file+'.json.gz',here))));
    const control=await archive('caster-findings'),controlTrace=await archive('trace-foreground');
    findings.depth=raw.depth;
    findings.controlComparison=scoreOrdinaryDepth(control,controlTrace,findings,actual);
    await writeFile(path.join(output,'caster-findings.json'),JSON.stringify(findings,null,2));
    if (!findings.controlComparison.passed) throw Error('Ordinary builder comparison differs; inspect caster-findings.json');
  }
  if (mode?.startsWith('alias-')) {
    const receipt=raw.alias;
    for(const {name} of options.alias) {
      const pipelines=receipt.pipelines.filter(p=>p.name===name);
      const modules=receipt.modules.filter(p=>p.name===name);
      if(pipelines.length!==1 || pipelines[0].handleReused!==options.active ||
         !modules.length || modules.some(m=>m.reused!==options.active))
        throw Error('Unverified native module/pipeline control: '+name);
    }
    if(raw.depth.length!==9) throw Error('Incomplete transition depth readback');
    findings.alias=receipt;findings.depth=raw.depth;
  }
  if (mode==='replay') {
    findings.replay=options.replay.map(recipe=>{
      const row=rows.find(r=>r.request.descriptor===recipe.descriptor);
      const prepared=raw.prewarm?.rows.find(r=>r.descriptor===recipe.descriptor);
      if (!row?.firstDraw || !prepared || prepared.error || !Number.isFinite(prepared.end)) throw Error('Missing normal draw or failed replay');
      return {descriptor:recipe.descriptor,request:row.request.requestedAt,prepared:prepared.end,
        completedBeforeNormalRequest:prepared.end<row.request.requestedAt,ordinaryDraws:row.firstDraw.draws};
    });
  }
  await writeFile(path.join(output,'caster-findings.json'),JSON.stringify(findings,null,2));
  console.log('Matched station poses',actual.witnesses.length,'late shadow requests',rows.length);
}

export function scoreOrdinaryDepth(control,controlTrace,measured,trace) {
  const drawMap=f=>Object.fromEntries(Object.entries(f.counts).filter(([,v])=>v.draws)
    .map(([k,v])=>[k,v.draws]).sort(([a],[b])=>a.localeCompare(b)));
  const mismatchedDrawFrames=trace.frames.filter((f,i)=>controlTrace.frames[i]?.frame!==f.frame ||
    JSON.stringify(drawMap(f))!==JSON.stringify(drawMap(controlTrace.frames[i]))).map(f=>f.frame);
  const matchedWitnesses=trace.witnesses.filter((w,i)=>w===controlTrace.witnesses[i]).length;
  const maps=(measured.depth??[]).map(d=>{
    const before=control.depth.find(p=>p.pose===d.pose && p.pass===d.pass);
    return {pose:d.pose,pass:d.pass,observed:d.sha,reference:before?.sha,texels:d.width*d.height,
      matched:!!before && before.width===d.width && before.height===d.height && before.format===d.format && before.sha===d.sha};
  });
  const exactMaps=maps.length===9 && new Set(maps.map(m=>m.pose+'/'+m.pass)).size===9 && maps.every(m=>m.matched);
  const frames=trace.frames.length;
  return {controlSource:control.source,controlBundle:control.bundle,frames,matchedWitnesses,mismatchedDrawFrames,
    ordinaryDraws:trace.frames.reduce((n,f)=>n+Object.values(drawMap(f)).reduce((s,v)=>s+v,0),0),
    maps,matchedDepthTexels:maps.filter(m=>m.matched).reduce((n,m)=>n+m.texels,0),
    passed:exactMaps && frames===120 && matchedWitnesses===120 && !mismatchedDrawFrames.length};
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) await run();
