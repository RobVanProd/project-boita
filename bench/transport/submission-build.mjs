/** Build isolated production variants for the station submission experiment. */
import {build, preview} from 'vite';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

const variants=['control','shared-wind','wide-cells'];
const variant=process.argv[2];
if (!variants.includes(variant)) throw Error('Choose control, shared-wind or wide-cells.');
if (!existsSync('public/assets/vehicles/city-sample/city-04-close.glb')) {
  throw Error('Install the production City fleet and near pickup panels before running this experiment.');
}
const outDir=path.resolve('bench/results/station-submission/builds',variant);
const plugin={
  name:'station-vegetation-controls',
  enforce:'pre',
  async load(id) {
    if (!id.endsWith('/vegetation/index.ts')) return;
    let source=await readFile(id,'utf8');
    for (const [name,initial] of [['clock',0],['wind',1],['previousClock',0],['previousWind',1]]) {
      const pattern=new RegExp('\\b'+name+' = uniform\\('+initial+'\\)(?:\\.setGroup\\(renderGroup\\))?','g');
      if ([...source.matchAll(pattern)].length!==1) throw Error('Wind parameter changed: '+name);
      const scope=variant==='shared-wind'?'.setGroup(renderGroup)':'';
      source=source.replace(pattern,name+' = uniform('+initial+')'+scope);
    }
    if (variant==='wide-cells') {
      const original='Math.floor((p.z + 64) / 128)';
      if (!source.includes(original)) throw Error('Vegetation partition changed.');
      source=source.replace(original,'Math.floor((p.z + 128) / 256)');
    }
    return source;
  },
};
await build({plugins:[plugin],build:{outDir}});
if (!process.argv.includes('--build-only')) {
  const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:5483+variants.indexOf(variant),strictPort:true}});
  server.printUrls();
}
