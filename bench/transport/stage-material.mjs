import {build,normalizePath} from 'vite';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

// Rebuild a single material family from the archived source while keeping
// the candidate camera, geometry layout, lighting field and pipeline.
const [baselineArg,outputArg,family]=process.argv.slice(2);
const families={surfaces:['world/settlement','world/sidewalk','world/terrain'],foliage:['vegetation/index','vegetation/material','vegetation/verge-scan']};
if(!baselineArg||!outputArg||!Object.hasOwn(families,family))throw Error('Usage: node stage-material.mjs BASELINE_SOURCE OUTPUT surfaces|foliage');
const output=path.resolve(outputArg), archive=path.resolve(baselineArg);
if(!output.startsWith(path.resolve('bench/results/transport')+path.sep))throw Error('Use an output under bench/results/transport.');
const files=new Map(),digests={};for(const file of families[family]){
  const name='src/'+file+'.ts', bytes=await readFile(path.join(archive,name));
  files.set(normalizePath(path.resolve(name)),bytes.toString('utf8'));
  digests[name]=createHash('sha256').update(bytes).digest('hex');
}
await mkdir(output,{recursive:true});
await build({build:{outDir:output,emptyOutDir:false},plugins:[{name:'replay-archived-materials',enforce:'pre',load(id){return files.get(normalizePath(id))??null;}}]});
await writeFile(path.join(output,'treatment.json'),JSON.stringify({family,sha256:digests},null,2));
