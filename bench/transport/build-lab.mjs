import { build } from 'vite';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Keep the laboratory reproducible after a clean street build using only the
// incorporated models. Unreal packages and source texture exports stay private.
const incorporated=path.resolve(process.env.BIOTA_LAB_VEHICLES ?? 'bench/results/ten-metre/fab-variety/lab-assets');
const served=path.resolve('dist/assets/lab-vehicles');
if(existsSync(path.join(incorporated,'manifest.json'))) {
  await mkdir(served,{recursive:true});
  if(await realpath(incorporated)!==await realpath(served)) {
    const manifest=JSON.parse(await readFile(path.join(incorporated,'manifest.json'),'utf8'));
    for(const id of ['pickup','sedan','city-close']) {
      if(!manifest[id])continue;
      if(manifest[id].file!==id+'.glb')throw Error('Unexpected lab vehicle path');
      await copyFile(path.join(incorporated,id+'.glb'),path.join(served,id+'.glb'));
    }
    await copyFile(path.join(incorporated,'manifest.json'),path.join(served,'manifest.json'));
  }
} else if (!existsSync(path.join(served,'manifest.json'))) {
  await mkdir(served,{recursive:true});
  await writeFile(path.join(served,'manifest.json'),'{}\n');
}

const optics=process.argv.includes('--oak-optics');
const study=optics?[(await import('./oak-optics-plugin.mjs')).oakOpticsPlugin()]:[];
const route=optics?'lab-oak-optics':'lab';
await build({
  base: '/'+route+'/',
  publicDir: false,
  build: {outDir:path.join('dist',route),emptyOutDir:true},
  plugins:[...study,{name:'roadside-laboratory',transformIndexHtml:{order:'pre',handler(){
    return [
      {tag:'script',injectTo:'head-prepend',children:`
        const labURL = new URL(location.href);
        for (const [k,v] of Object.entries({transportFixture:'1',quality:'high',hideUI:'1',freeze:'1',time:'42',preset:'V2'})) labURL.searchParams.set(k,v);
        if (!labURL.searchParams.has('weather')) labURL.searchParams.set('weather','noon');
        history.replaceState(null,'',labURL);
      `},
      {tag:'script',attrs:{type:'module'},children:"import '/bench/transport/lab-client.ts'"},
    ];
  }}}]
});
