import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';

const here=new URL('./',import.meta.url),root=fileURLToPath(new URL('../../',here));
const arms={
  stock:['http://127.0.0.1:5211','bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b'],
  pilot:['http://127.0.0.1:5215','04da299c85d93f524b95edd21a632ad664b6e9cb1ebb34403997bf39d7e0b33d'],
};
const plans={
  station:'4b497d5b223f66277239bbb50503422982f159c7',
  coast:'461847c652006b6ac8b3fbee538fd9f7fef5c285',
};
export function ordinaryRunner(mode){
  let source=execFileSync('git',['cat-file','blob',plans[mode]],{cwd:root,encoding:'utf8'});
  const replace=(a,b)=>{if(source.split(a).length!==2)throw Error('Pinned pacing runner changed');source=source.replace(a,b);};
  if(mode==='station'){
    replace("from './submission-instrument.mjs'",'from '+JSON.stringify(new URL('submission-instrument.mjs',here).href));
    replace("new URL('./station-replay.json',import.meta.url)",'new URL('+JSON.stringify(new URL('station-replay.json',here).href)+')');
  }
  return source;
}

async function run(){
  const [arm,mode,out]=process.argv.slice(2);
  if(!arms[arm]||!plans[mode]||!out||!process.env.BIOTA_COMMIT_RECEIPT)throw Error('Expected stock|pilot station|coast OUT and system commit guard');
  const [url,expected]=arms[arm],html=await(await fetch(url)).text();
  const entry=html.match(/<script\b[^>]*\bsrc="([^"]*\/assets\/index-[^"]+\.js)"/)?.[1];
  if(!entry || createHash('sha256').update(new Uint8Array(await(await fetch(new URL(entry,url))).arrayBuffer())).digest('hex')!==expected)throw Error('Unexpected entry before opening');
  const dir=path.join(root,'bench/results/station-geometry-ordinary-runners');
  await mkdir(dir,{recursive:true});await mkdir(out,{recursive:true});
  const file=path.join(await mkdtemp(path.join(dir,mode+'-')),'runner.mjs');
  await writeFile(file,ordinaryRunner(mode));
  process.argv=[process.argv[0],file,url,out,...(mode==='station'?['pace','foreground','first-playable']:[expected])];
  await import(pathToFileURL(file).href);
  const raw=JSON.parse(await readFile(path.join(out,mode==='station'?'pace-foreground.json':'tour-warm-2.json')));
  const bundle=mode==='station'?raw.bundle:raw.sha256,revision=mode==='station'?raw.settings.commit:raw.diagnostics.commit;
  if(bundle!==expected||revision!=='d1c0706a343cef6be82ef2d7657b63ebb564c213')throw Error('Unexpected release in pacing receipt');
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)await run();
