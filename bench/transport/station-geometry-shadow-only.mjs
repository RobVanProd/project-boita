import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {workRunner,scoreShadowWork} from './station-shadow-work-trial.mjs';
import {installStationDepthReadback} from './station-shadow-depth.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const source='d1c0706a343cef6be82ef2d7657b63ebb564c213';
const trial='04da299c85d93f524b95edd21a632ad664b6e9cb1ebb34403997bf39d7e0b33d';
const hash=data=>createHash('sha256').update(data).digest('hex');

export function shadowOnlyRunner(freshPilot=false){
  const original=execFileSync('git',['cat-file','blob','4b497d5b223f66277239bbb50503422982f159c7'],{cwd:root,encoding:'utf8'});
  let s=workRunner(original,'geometry');
  function replace(before,after){
    if(s.split(before).length!==2)throw Error('Pinned station runner changed at '+before.slice(0,65));
    s=s.replace(before,()=>after);
  }
  function region(start,end,after){
    const a=s.indexOf(start),b=s.indexOf(end,a);
    if(a<0 || b<a)throw Error('Missing pinned station region');
    replace(s.slice(a,b),after);
  }
  replace('const recipe=JSON.parse(raw);','const recipe=JSON.parse(raw);recipe.width=768;recipe.height=432;');
  replace('    let sample=0;const pipeline=', '    let sample=0;window.__restartStationSampler=()=>{sample=0;pipeline.temporal._jitterIndex=0;pipeline.resetHistory();};const pipeline=');
  region('  const cdp=await page.context().newCDPSession(page);','  const report=await page.evaluate(',
    '  await page.evaluate(()=>{window.__submissionAudit=window.__stationShadowAudit;});\n'+
    '  await page.evaluate('+installStationDepthReadback.toString()+',true);\n');
  region("    for(let run=0;run<(mode==='pace'?4:1);run++){","      const route=mode==='still'?",
    `    const depthRuns=[];
    const csm=window.__BIOTA_TRANSPORT__.atmosphere.csm;
    const cameras=csm.lights.map(l=>l.shadow.camera);
    if(cameras.length!==3 || new Set(cameras).size!==3 || cameras.some(c=>c.userData.biotaStreetAttributeTrial!==true) ||
       csm.cabinSun.light.shadow.camera.userData.biotaStreetAttributeTrial)throw Error('Unexpected shadow camera registration');
    for(let run=0;run<${freshPilot?1:2};run++){
      ${freshPilot?'':'for(const camera of cameras)camera.userData.biotaStreetAttributeTrial=run===1;'}
      window.__restartStationSampler();
      depthRuns.push([]);
`);
  replace("        const counts=mode==='trace'?window.__submissionAudit.end():null;",`        const counts=window.__submissionAudit.end();
        await window.__readStationShadowDepth(i);
        depthRuns[run].push(...window.__stationDepthRows.splice(0));`);
  replace('return {frames,witnesses,photos,firstRenderedCamera,long:', 'return {frames,witnesses,photos,depthRuns,firstRenderedCamera,long:');
  region("  if(mode==='trace'){\n    const completed=","  if (firstUse && (!report.focused",'');
  return s;
}

export function scoreShadowOnly(raw,reference,knownMaps,freshControl=null) {
  assert.equal(raw.settings.commit,source);assert.equal(raw.bundle,trial);
  assert.deepEqual(raw.settings.internalResolution,{width:768,height:432});
  assert.equal(raw.settings.profile,'high');assert.equal(raw.settings.sourceDirty,false);
  const roster=freshControl?[['pilot',0]]:[['stock',0],['pilot',1]];
  assert.equal(raw.witnesses.length,120*roster.length);assert.equal(raw.audit.frames.length,120*roster.length);
  const arms={},failures=[];
  for(const [arm,index] of roster){
    const slice=list=>list.slice(120*index,120*(index+1));
    const frames=slice(raw.audit.frames),witnesses=slice(raw.witnesses);
    const mismatches=[],sums={backendDraws:0,listBuilds:0,plainListBuilds:0,setGeometry:0};
    const cascades={};
    for(const name of ['0','1','2','cabin']){
      cascades[name]={...sums};
      for(const f of frames){
        const count=f.geometry[name]??{};
        const prefix=name==='cabin'?'cabin shadow/':'shadow '+name+'/';
        const expected=Object.entries(reference.frames[f.i].counts).filter(([key])=>key.startsWith(prefix)).reduce((n,[,v])=>n+v.draws,0);
        if((count.backendDraws??0)!==expected)mismatches.push({light:name,pose:f.i,expected,actual:count.backendDraws??0});
        if(f.i>=45 && f.i<112)for(const field of Object.keys(sums))cascades[name][field]+=count[field]??0;
      }
    }
    const witnessMismatches=witnesses.flatMap((w,i)=>w===reference.witnesses[i]?[]:[i]);
    arms[arm]={cascades,witnessMismatches,drawMismatches:mismatches};
    if(mismatches.length||witnessMismatches.length)failures.push(arm+' failed registered pose or draw counts');
    else scoreShadowWork({...raw,witnesses,audit:{...raw.audit,frames}},reference);
  }
  if(freshControl){
    assert.equal(freshControl.bundle,trial);assert.equal(freshControl.settings.commit,source);
    const stock=freshControl.depthRuns[0];
    assert.deepEqual(stock.filter(d=>d.pass==='street 0'||d.pass==='cabin'),knownMaps);
    scoreShadowWork({...freshControl,witnesses:freshControl.witnesses.slice(0,120),audit:{...freshControl.audit,frames:freshControl.audit.frames.slice(0,120)}},reference);
  }
  const stock=freshControl?freshControl.depthRuns[0]:raw.depthRuns[0],pilot=raw.depthRuns.at(-1);
  assert.equal(stock.length,21);assert.equal(pilot.length,21);
  const differences=pilot.filter((d,i)=>{const s=stock[i];assert.equal(d.pose,s.pose);assert.equal(d.pass,s.pass);
    assert.deepEqual([d.width,d.height,d.format],[2048,2048,s.format]);return d.sha!==s.sha;}).map(d=>({pose:d.pose,pass:d.pass}));
  if(differences.length)failures.push('Different full depth images');
  const registered=stock.filter(d=>d.pass==='street 0'||d.pass==='cabin');
  assert.deepEqual(registered,knownMaps);
  const anchoredPilotMatches=pilot.filter(d=>knownMaps.some(s=>s.pose===d.pose&&s.pass===d.pass&&s.sha===d.sha)).length;
  return {source,bundle:trial,viewport:[768,432],posesPerArm:120,pairedDepthMaps:21,matchedDepthMaps:21-differences.length,
    anchoredStockMatches:registered.length,anchoredPilotMatches,differences,arms,failures,passed:!failures.length};
}

async function run(){
  const [url,out,freshStockFile]=process.argv.slice(2);
  if(!out || !process.env.BIOTA_COMMIT_RECEIPT)throw Error('Set BIOTA_COMMIT_RECEIPT and use --import ./bench/transport/station-commit-guard.mjs');
  const base=new URL(url);
  if(!['127.0.0.1','localhost'].includes(base.hostname))throw Error('Expected local candidate');
  const html=await(await fetch(base)).text();
  const entry=html.match(/<script\b[^>]*\bsrc="([^"]*\/assets\/index-[^"]+\.js)"/)?.[1];
  if(!entry||hash(new Uint8Array(await(await fetch(new URL(entry,base))).arrayBuffer()))!==trial)throw Error('Unexpected candidate module');
  const parent=path.join(root,'bench/results/station-geometry-runners');
  await mkdir(parent,{recursive:true});await mkdir(out,{recursive:true});
  const file=path.join(await mkdtemp(path.join(parent,'capture-')),'runner.mjs');
  await writeFile(file,shadowOnlyRunner(!!freshStockFile));
  process.argv=[process.argv[0],file,url,out,'trace','foreground','first-playable'];
  await import(pathToFileURL(file).href);
  const native=JSON.parse(await readFile(path.join(out,'trace-foreground.json')));
  const read=async name=>JSON.parse(gunzipSync(await readFile(new URL('../../docs/media/coastal-d1c0706/station-casters/alias-control-'+name+'.json.gz',import.meta.url))));
  const [ref,maps]=await Promise.all([read('trace-foreground'),read('caster-findings')]);
  const control=freshStockFile?JSON.parse(await readFile(freshStockFile)):null;
  const result=scoreShadowOnly(native,ref,maps.depth,control);
  await writeFile(path.join(out,'analysis.json'),JSON.stringify(result,null,2)+'\n');
  console.log('Compared',result.posesPerArm,'poses,',result.matchedDepthMaps,'matched A/B depth maps');
  if(!result.passed)throw Error(result.failures.join(', '));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)await run();
