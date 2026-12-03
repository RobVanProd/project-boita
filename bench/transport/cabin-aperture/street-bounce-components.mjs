/** Split the retained street bounce only after reconstructing the hardware field readback. */
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {Color,Vector3} from 'three';
import {CoastalIrradiance} from '../../../src/atmosphere/irradiance.ts';
import {SkyTransport} from '../../../src/atmosphere/sky-transport.ts';
import {WEATHER} from '../../../src/atmosphere/environment.ts';

const [registered,captures,reference,out]=process.argv.slice(2);
const read=async file=>JSON.parse(await readFile(file));
const recipe=await read(registered), fieldBytes=gunzipSync(await readFile('public/assets/lighting/coastal-irradiance.bin.gz'));
const field=new CoastalIrradiance(fieldBytes), sky=new SkyTransport(), weather=WEATHER.noon;
const sun=new Color('#fff6e7');
const y=rgb=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
const mean=a=>a.reduce((x,v)=>x+v,0)/a.length;
const audit=[];
for(const pose of recipe.views.filter(v=>v.time===42)){
  const original=await read(path.join(captures,pose.id+'-42-noon.json'));
  sky.update('noon',weather.skyRadiance,new Vector3(1,1,1),new Vector3(...original.sunDirection),
    new Vector3(...sun.toArray()).multiplyScalar(weather.intensity),weather.density);
  const cloud=(x,y,z)=>sky.sunRatioAt(x,y,z);
  function component(solar,skyE){
    field.setLighting('noon',sun,solar,skyE,cloud);
    return pose.receivers.map(w=>y(field.sampleAt(new Vector3(...w.world),new Vector3(...w.traceNormal)).bounceIrradiance.toArray())/Math.PI);
  }
  const physical=component(weather.intensity,sky.skyIrradiance), skyOnly=component(0,sky.skyIrradiance);
  const gpu=original.samples.unitIndirect.map((s,i)=>y(s.rgba)-y(original.samples.unitSky[i].rgba));
  const discrepancy=mean(gpu.map((v,i)=>Math.abs(v-physical[i])))/mean(gpu);
  if(discrepancy>.01)throw Error('CPU does not reproduce GPU bounce at '+pose.id+' '+discrepancy);
  const refs={};
  for(const name of ['bounce','bounce-with-sun']){
    const reps=await Promise.all([17,83].map(seed=>read(path.join(reference,'street-'+name+'-1024-'+seed+'.json'))));
    refs[name]=reps[0].rows.filter(r=>r.id.startsWith(pose.id+'/')).map(row=>
      mean(reps.map(r=>y(r.rows.find(s=>s.id===row.id).rgb))));
  }
  const cpuSun=physical.map((v,i)=>v-skyOnly[i]), refSun=refs['bounce-with-sun'].map((v,i)=>v-refs.bounce[i]);
  audit.push({view:pose.id,weather:'noon',time:42,cpuVsNativeNormalizedAbsolute:discrepancy,nativeBounce:mean(gpu),recreatedBounce:mean(physical),
    streetSkyDriven:mean(skyOnly),cyclesSkyDriven:mean(refs.bounce),streetSunDriven:mean(cpuSun),cyclesSunDriven:mean(refSun),
    largestImperfectLinearityNote:'The packed field quantizes sky-only and combined light independently. Their difference estimates the direct-solar contribution.'});
}
await writeFile(out,JSON.stringify(audit,null,2)+'\n');
console.log(audit);
