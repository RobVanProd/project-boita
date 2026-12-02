/** Build a private water-component control from a clean worktree. */
import path from 'node:path';
import {build} from 'vite';
const [rootArg,outArg]=process.argv.slice(2);
if(!rootArg||!outArg)throw Error('Supply a clean release and unused output directory');
const root=path.resolve(rootArg),outDir=path.resolve(outArg);
let transformed=false;
await build({root,build:{outDir,emptyOutDir:false},plugins:[{name:'water-component-control',enforce:'pre',transform(src,id){
  if(!id.replaceAll('\\','/').endsWith('/src/water/material.ts'))return;
  let s=src;
  function one(from,to){if(s.split(from).length!==2)throw Error('Changed water fixture hook: '+from);s=s.replace(from,to);}
  one('class CoastalWaterLightingModel', "import {uniform} from 'three/tsl';\nconst component=uniform(0);\nclass CoastalWaterLightingModel");
  one('const transmitted = source.mul(', 'const transmitted = component.equal(1).select(vec3(0),source).mul(');
  one('incoming.radiance.assign(reflectedCoast(incoming.radiance,this.opaque,this.depth));',
      'incoming.radiance.assign(component.equal(2).select(incoming.radiance,reflectedCoast(incoming.radiance,this.opaque,this.depth)));');
  one('context.outgoingLight.assign(mix(context.outgoingLight.add(inscattered), litFoam, this.foamCoverage));',
      'context.outgoingLight.assign(component.equal(4).select(vec3(.10),component.equal(3).select(inscattered,mix(context.outgoingLight.add(inscattered),litFoam,this.foamCoverage))));');
  one('{ super(parameters); }','{ super(parameters); this.userData.coastalWaterStudy=component; }');
  transformed=true;return s;
}}]});
if(!transformed)throw Error('Missing water shader');
