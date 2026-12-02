/** Stage the BIR2 diffuse visibility fixture and emit its CPU-inspectable
 * coefficients. Compare against ?skyVisibility=legacy in the same build. */
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {build, preview} from 'vite';

const root=path.resolve('bench/results/transport');
const target=path.resolve(process.argv[2]??path.join(root,'conditional-sky-production'));
if(!target.startsWith(root+path.sep))throw Error('Use a private directory under bench/results/transport.');
const source=gunzipSync(await readFile('public/assets/lighting/coastal-irradiance.bin.gz'));
if(source.toString('ascii',0,4)!=='BIR2')throw Error('Expected a BIR2 volume');
const [nx,ny,nz,stride]=source.subarray(4,8);
const count=6*nx*ny*nz;
const start=8+stride*count;
if(source.length!==start+count)throw Error('Invalid BIR2 length');
const raw=Uint8Array.from({length:count},(_,i)=>source[8+i*stride]);
const support=source.subarray(start);
const provenance=JSON.parse(await readFile('public/assets/lighting/provenance.json','utf8'));
const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const upperAxes=axes.map(axis=>{
  let upper=0,full=0;
  for(let i=0;i<provenance.raysPerProbe;i++){
    const y=1-2*(i+.5)/provenance.raysPerProbe;
    const r=Math.sqrt(1-y*y),a=i*2.399963229728653;
    const cosine=Math.max(0,axis[0]*r*Math.cos(a)+axis[1]*y+axis[2]*r*Math.sin(a));
    full+=cosine;if(y>0)upper+=cosine;
  }
  return upper/full;
});
await mkdir(target,{recursive:true});
await Promise.all([
  writeFile(path.join(target,'support.u8'),support),
  writeFile(path.join(target,'check-old.u8'),raw),
  writeFile(path.join(target,'open-axes.json'),JSON.stringify({openAxes:provenance.skyVisibility.openAxes,upperAxes},null,2)),
  writeFile(path.join(target,'production.json'),JSON.stringify({volume:provenance.sha256,rawVisibility:createHash('sha256').update(raw).digest('hex'),conditioned:createHash('sha256').update(support).digest('hex')},null,2))
]);
const app=path.join(target,'app'),port=Number(process.argv[3]??5293);
const entry=`import {buildTransportFixture,buildTransportSurround} from '/bench/transport/fixture.ts';
import {exportFixture} from '/bench/transport/export.ts';
import {bakeFixtureMaterials} from '/bench/transport/bake.ts';
window.__BIOTA_FIXTURE_TOOLS__={buildTransportFixture,buildTransportSurround,exportFixture,bakeFixtureMaterials};`;
await build({build:{outDir:app,emptyOutDir:false},plugins:[{name:'private-fixture-tools',transformIndexHtml:{order:'pre',handler(){return [{tag:'script',attrs:{type:'module'},children:entry}];}}}]});
const server=await preview({build:{outDir:app},preview:{host:'127.0.0.1',port,strictPort:true}});
server.printUrls();
