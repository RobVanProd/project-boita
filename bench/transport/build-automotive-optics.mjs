import {build} from 'vite';
const entry=process.argv.includes('--corrected')?'lab-vehicle-optics-corrected':'lab-vehicle-optics';
const standalone=process.argv.indexOf('--standalone');
const fixture=process.argv.includes('--registered') ? "import {registeredWindshield} from '/bench/transport/windshield-registered.mjs';window.__registeredWindshield=registeredWindshield;" : process.argv.includes('--windshield') ? "import {windshieldStudy} from '/bench/transport/windshield-near.mjs';window.__windshieldStudy=windshieldStudy;" : "import {vehicleOptics} from '/bench/transport/automotive-optics.mjs';window.__vehicleOptics=vehicleOptics;";
const out=standalone<0?'dist/'+entry:process.argv[standalone+1];
await build({base:standalone<0?'/'+entry+'/':'/',publicDir:standalone<0?false:'public',build:{outDir:out,emptyOutDir:true},plugins:[{name:'vehicle-optical-controls',transformIndexHtml:{order:'pre',handler(){return [{tag:'script',attrs:{type:'module'},children:fixture}]}}}]});
