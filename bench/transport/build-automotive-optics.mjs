import {build} from 'vite';
const entry=process.argv.includes('--corrected')?'lab-vehicle-optics-corrected':'lab-vehicle-optics';
await build({base:'/'+entry+'/',publicDir:false,build:{outDir:'dist/'+entry,emptyOutDir:true},plugins:[{name:'vehicle-optical-controls',transformIndexHtml:{order:'pre',handler(){return [{tag:'script',attrs:{type:'module'},children:"import {vehicleOptics} from '/bench/transport/automotive-optics.mjs';window.__vehicleOptics=vehicleOptics;"}]}}}]});
