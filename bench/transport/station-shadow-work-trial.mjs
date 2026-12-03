import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {installStationShadowWork} from './station-shadow-work.mjs';
const here=new URL('.',import.meta.url),pinned='4b497d5b223f66277239bbb50503422982f159c7';

/** Fixed route, lens, focus and original first interaction from the archived orthodox recorder. */
export function workRunner(source,mode) {
  if(!['identity','identity-active-slots','stages','geometry'].includes(mode))throw Error('Choose identity, identity-active-slots, stages or geometry');
  function swap(a,b) {if(source.split(a).length!==2)throw Error('Station anchor changed: '+a);source=source.replace(a,b);}
  swap("from './submission-instrument.mjs'",'from '+JSON.stringify(new URL('./submission-instrument.mjs',here).href));
  swap("new URL('./station-replay.json',import.meta.url)",'new URL('+JSON.stringify(new URL('./station-replay.json',here).href)+')');
  const script='('+installStationShadowWork.toString()+')('+JSON.stringify(mode)+');';
  swap('  await page.goto(url.href','  await page.addInitScript({content:'+JSON.stringify(script)+'});\n  await page.goto(url.href');
  swap('    await page.evaluate(installSubmissionAudit);','    await page.evaluate(()=>{window.__submissionAudit=window.__stationShadowAudit;});');
  return source;
}

export function scoreShadowWork(record,reference) {
  const audit=record.audit,frames=audit.frames;
  if(record.witnesses.length!==120 || frames.length!==120 || record.witnesses.some((h,i)=>h!==reference.witnesses[i]))
    throw Error('Station pose witnesses differ');
  if(frames.some(f=>f.unexaminedBundleExecutions))throw Error('An existing shadow bundle has unobserved native commands');
  const columns=['geometryAndDraw','pipelineAndMaterial','vertexAndIndexBuffers','bindGroupsAndOffsets','fullNativeState'];
  const result={mode:audit.mode,source:record.settings.commit,bundle:record.bundle,matchedPoses:120,cascades:{}};
  for(const light of ['0','1','2','cabin']) {
    const expected=(i)=>Object.entries(reference.frames[i].counts).filter(([k])=>k.startsWith(
      light==='cabin'?'cabin shadow/':'shadow '+light+'/')).reduce((sum,[,v])=>sum+v.draws,0);
    if(audit.mode.startsWith('identity')) {
      if(frames.some((f,i)=>f.draws[light].length!==expected(i)))throw Error('Missing native calls for light '+light);
      const seen=columns.map(()=>new Set()),hits=columns.map(()=>0),all=new Set();
      const declaredSeen=new Set();let declaredHits=0;
      let drawCount=0,eligible=0;
      for(const f of frames) {
        for(const row of f.draws[light]) {
          if(f.i<45 && row[5])for(let j=0;j<columns.length;j++)seen[j].add(row[j]);
          if(row[5] && f.i<45 && row.length>6)declaredSeen.add(row[6]);
          if(f.i>=45 && f.i<112) {
            drawCount++;
            if(row[5]){
              eligible++;all.add(row[4]);
              if(row.length>6 && declaredSeen.has(row[6]))declaredHits++;
              for(let j=0;j<columns.length;j++)if(seen[j].has(row[j]))hits[j]++;
            }
          }
        }
      }
      result.cascades[light]={drawCount,eligible,openingFullStates:seen[4].size,movingFullStates:all.size,
        openingHits:Object.fromEntries(columns.map((name,j)=>[name,hits[j]])),
        ...(audit.mode==='identity-active-slots'?{openingHitsWithOnlyDeclaredVertexSlots:declaredHits}:{})};
    } else if(audit.mode==='geometry') {
      const totals={backendDraws:0,setGeometry:0,listBuilds:0,plainListBuilds:0};
      for(const f of frames) {
        const counts=f.geometry[light]??{};
        if((counts.backendDraws??0)!==expected(f.i))throw Error('Shadow backend draw count differs for '+light);
        if(f.i>=45 && f.i<112)for(const name of Object.keys(totals))totals[name]+=counts[name]??0;
      }
      result.cascades[light]=totals;
    } else {
      const sums={},samples=frames.filter(f=>f.i>=45 && f.i<112);
      if(frames.some(f=>(f.times[light]?.['backend draw']?.[0]??0)!==expected(f.i)))
        throw Error('Shadow backend draw count differs for '+light);
      for(const f of samples) {
        if((f.times[light]?.renderObject?.[0]??0)!==f.callbacks[light])throw Error('Incomplete object timing');
        for(const [name,[calls,inclusive,exclusive]] of Object.entries(f.times[light]??{})) {
          const r=sums[name]??={calls:0,inclusiveMs:0,exclusiveMs:0};
          r.calls+=calls;r.inclusiveMs+=inclusive;r.exclusiveMs+=exclusive;
        }
      }
      for(const r of Object.values(sums))for(const k of Object.keys(r))r[k]/=samples.length;
      result.cascades[light]={frames:samples.length,perFrame:sums};
    }
  }
  return result;
}

async function run(){
  const [base,out,mode,source,sha]=process.argv.slice(2);
  if(!base || !out || !/^[\da-f]{40}$/.test(source??'') || !/^[\da-f]{64}$/.test(sha??''))throw Error('Usage: URL OUT identity|stages SOURCE_SHA BUNDLE_SHA');
  const url=new URL(base);if(!['127.0.0.1','localhost'].includes(url.hostname))throw Error('Native loopback required');
  const html=await (await fetch(url)).text(),script=/<script\b[^>]*\bsrc="([^"]*\/assets\/index-[^"]+\.js)"/.exec(html);
  if(!script || createHash('sha256').update(Buffer.from(await (await fetch(new URL(script[1],url))).arrayBuffer())).digest('hex')!==sha)
    throw Error('Unexpected native build before capture');
  const root=fileURLToPath(new URL('../../',here)),temp=path.join(root,'bench','results','station-shadow-work-runner');
  const original=execFileSync('git',['cat-file','blob',pinned],{cwd:root,encoding:'utf8'});
  await mkdir(temp,{recursive:true});const file=path.join(await mkdtemp(path.join(temp,'capture-')),'runner.mjs');
  await writeFile(file,workRunner(original,mode));
  process.argv=[process.argv[0],file,base,out,'trace','foreground','first-playable'];
  await import(pathToFileURL(file).href);
  const raw=JSON.parse(await readFile(path.join(out,'trace-foreground.json')));
  if(raw.settings.commit!==source || raw.bundle!==sha)throw Error('Runtime provenance changed');
  const ref=JSON.parse(gunzipSync(await readFile(new URL('../../docs/media/coastal-d1c0706/station-casters/builder-b896-trace-foreground.json.gz',here))));
  const result=scoreShadowWork(raw,ref);
  await writeFile(path.join(out,'shadow-work.json'),JSON.stringify(result,null,2)+'\n');
  console.log('Verified',result.mode,result.matchedPoses,'poses',result.bundle);
}
if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)await run();
