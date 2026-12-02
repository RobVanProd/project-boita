import { build,preview } from 'vite';
import path from 'node:path';
const outDir=path.resolve(process.argv[2]??'bench/results/transport/private-app');
const port=Number(process.argv[3]??5254);
await build({build:{outDir,emptyOutDir:false},plugins:[{name:'private-fixture-tools',transformIndexHtml:{order:'pre',handler(){return [{tag:'script',attrs:{type:'module'},children:"import {buildTransportFixture,buildTransportSurround} from '/bench/transport/fixture.ts'; import {exportFixture} from '/bench/transport/export.ts'; import {bakeFixtureMaterials} from '/bench/transport/bake.ts'; window.__BIOTA_FIXTURE_TOOLS__={buildTransportFixture,buildTransportSurround,exportFixture,bakeFixtureMaterials};"}]}}}]});
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port,strictPort:true}});server.printUrls();
