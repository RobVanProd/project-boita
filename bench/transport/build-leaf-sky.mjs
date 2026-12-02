import { build } from 'vite';

// Two local bundles differ only in the optional backside-lighting hook. Both
// use the original frozen oak so existing physical geometry hashes can be tested.
for (const candidate of [false,true]) {
  const slug = candidate ? 'lab-leaf-transport' : 'lab-leaf-control';
  await build({
    base: '/'+slug+'/',publicDir:false,build:{outDir:'dist/'+slug,emptyOutDir:true},
    plugins:[
      {name:'canopy-transport-fixture',enforce:'pre',transform(source,id) {
        const file=id.replaceAll('\\','/');
        if(file.endsWith('/src/vegetation/index.ts')) {
          const search='makeLiveOak(800+i,false,true)';
          if(source.split(search).length!==2) throw Error('Original test oak source cannot be isolated');
          return source.replace(search,'makeLiveOak(800+i,false,false)');
        }
        if(candidate && file.endsWith('/bench/transport/lab.ts')) {
          const search='  return fixture;';
          if(source.split(search).length!==2)throw Error('Missing ten-metre laboratory hook');
          const setup="  addBacksideIrradiance(scene,group,window.__BIOTA_TRANSPORT__.field);\n";
          return "import {addBacksideIrradiance} from './leaf-sky';\n"+source.replace(search,setup+search);
        }
      }},
      {name:'lab-host',transformIndexHtml:{order:'pre',handler(){
        return [
          {tag:'script',injectTo:'head-prepend',children:`
            const labURL = new URL(location.href);
            for (const [k,v] of Object.entries({transportFixture:'1',quality:'high',hideUI:'1',freeze:'1',time:'42',preset:'V2'})) labURL.searchParams.set(k,v);
            if (!labURL.searchParams.has('weather')) labURL.searchParams.set('weather','noon');
            history.replaceState(null,'',labURL);
          `},
          {tag:'script',attrs:{type:'module'},children:"import '/bench/transport/lab-client.ts'"},
        ];
      }}}
    ]
  });
}
