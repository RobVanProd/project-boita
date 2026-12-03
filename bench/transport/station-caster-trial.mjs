import {execFileSync} from 'node:child_process';
import {mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import {classifyLateCasters} from './station-caster-programs.mjs';

const source = 'd1c0706a343cef6be82ef2d7657b63ebb564c213';
const bundle = 'bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b';
const baselineRecorder = '4b497d5b223f66277239bbb50503422982f159c7';
const here = new URL('.',import.meta.url);
const literal = rel=>JSON.stringify(new URL(rel,here).href);

/** Reuse the original registered route from Git without editing a user's recorder. */
export function stationCasterRunner(original, expected = {source,bundle}) {
  function replaceOnce(a,b) {
    if (original.split(a).length!==2) throw Error('Station recorder source anchor changed: '+a);
    original=original.replace(a,b);
  }
  replaceOnce("from './submission-instrument.mjs'",'from '+literal('submission-instrument.mjs'));
  replaceOnce("new URL('./station-replay.json',import.meta.url)",'new URL('+literal('station-replay.json')+')');
  replaceOnce('  await page.goto(url.href',`  await page.addInitScript({content:
    '(' + installPipelineIdentities.toString() + ')();(' + installStationCasterPrograms.toString() + ')();'});
  await page.goto(url.href`);
  replaceOnce('    window.__submissionStep=i=>{','    window.__submissionStep=i=>{\n      window.__stationCasterPrograms.enter(i);');
  replaceOnce('    await new Promise(requestAnimationFrame);\n    observer?.disconnect();',`    window.__casterResult=await window.__stationCasterPrograms.finish();
    await new Promise(requestAnimationFrame);
    observer?.disconnect();`);
  replaceOnce('  if(errors.length)throw Error',`  if (bundle!==${JSON.stringify(expected.bundle)} || settings.commit!==${JSON.stringify(expected.source)})
    throw Error('Unexpected station production source or compiled bytes');
  await writeFile(path.join(out,'caster-programs.json'),JSON.stringify(await page.evaluate(()=>window.__casterResult)));
  if(errors.length)throw Error`);
  return 'import {installPipelineIdentities} from '+literal('startup-beauty/cache-identity.mjs')+
    ';\nimport {installStationCasterPrograms} from '+literal('station-caster-programs.mjs')+';\n'+original;
}

async function run() {
  const [url,output,revision=source,digest=bundle]=process.argv.slice(2);
  if (!output || !url || !/^[a-f0-9]{40}$/.test(revision) || !/^[a-f0-9]{64}$/.test(digest))
    throw Error('Usage: node bench/transport/station-caster-trial.mjs URL OUTPUT [SOURCE_SHA BUNDLE_SHA256]');
  const repo=fileURLToPath(new URL('../../',here));
  const supplied=execFileSync('git',['cat-file','blob',baselineRecorder],{cwd:repo,encoding:'utf8'});
  const tempBase=path.join(repo,'bench','results','station-caster-runner');
  await mkdir(tempBase,{recursive:true});
  const file=path.join(await mkdtemp(path.join(tempBase,'capture-')),'runner.mjs');
  await writeFile(file,stationCasterRunner(supplied.replaceAll('\r\n','\n'),{source:revision,bundle:digest}));
  process.argv=[process.argv[0],file,url,output,'trace','foreground','first-playable'];
  await import(pathToFileURL(file).href);
  const raw=JSON.parse(await readFile(path.join(output,'caster-programs.json')));
  const actual=JSON.parse(await readFile(path.join(output,'trace-foreground.json')));
  const baseline=JSON.parse(gunzipSync(await readFile(new URL('../../docs/media/coastal-d1c0706/station-first-playable.json.gz',here))));
  const expected=baseline.witnesses.slice(0,120);
  if (expected.length!==120 || actual.witnesses.length!==120 || expected.some((h,i)=>actual.witnesses[i]!==h))
    throw Error('Registered camera/traffic/detail witnesses differ');
  const rows=classifyLateCasters(raw);
  await writeFile(path.join(output,'caster-findings.json'),JSON.stringify({source:revision,bundle:digest,matchedPoses:120,rows},null,2));
  console.log('Matched station poses',actual.witnesses.length,'late shadow requests',rows.length);
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) await run();
