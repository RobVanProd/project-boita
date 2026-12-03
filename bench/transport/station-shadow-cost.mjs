import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';

/** Estimate which measured object work belongs to repeatable native commands on the same named mesh. */
export function joinShadowCost(identity,timing) {
  if (identity.bundle!==timing.bundle || identity.settings.commit!==timing.settings.commit ||
    identity.audit.mode!=='identity' || timing.audit.mode!=='stages' ||
    JSON.stringify(identity.witnesses)!==JSON.stringify(timing.witnesses))throw Error('Mismatched native arms');
  const out={source:identity.settings.commit,bundle:identity.bundle,frames:67,cascades:{}};
  const forward=new Map(),reverse=new Map();
  for(const [id,x] of Object.entries(identity.audit.meshes)) {
    const y=timing.audit.meshes[id];
    if(!y)throw Error('Mesh identity differs across arms');
    const {geometryId:a,...xm}=x,{geometryId:b,...ym}=y;
    if(JSON.stringify(xm)!==JSON.stringify(ym) || forward.has(a) && forward.get(a)!==b ||
      reverse.has(b) && reverse.get(b)!==a)throw Error('Mesh identity or geometry sharing differs across arms');
    forward.set(a,b);reverse.set(b,a);
  }
  if(Object.keys(identity.audit.meshes).length!==Object.keys(timing.audit.meshes).length)throw Error('Mesh inventory differs');
  for(const light of ['0','1','2']) {
    const known=new Set(),weighted=new Map();
    for(const f of identity.audit.frames)for(const row of f.draws[light]) {
      if(f.i<45 && row[5])known.add(row[4]);
      if(f.i<45||f.i>=112)continue;
      const mesh=identity.audit.logicalMeshes[row[0]];
      if(!weighted.has(mesh))weighted.set(mesh,[0,0]);
      const x=weighted.get(mesh);x[0]++;
      if(row[5] && known.has(row[4]))x[1]++;
    }
    const stageTotals={};let fullHits=0,totalDraws=0,alwaysHitSources=0;
    for(let i=0;i<identity.audit.frames.length;i++)
      if(identity.audit.frames[i].callbacks[light]!==timing.audit.frames[i].callbacks[light])
        throw Error('Renderer callback counts differ across arms');
    for(const [mesh,[n,hits]] of weighted) {
      const times=timing.audit.holdoutObjectTimes[light]?.[mesh];
      if(!times || times['backend draw'][0]!==n)throw Error('Object timing has a different backend draw count');
      for(const [key,[,exclusiveMs]] of Object.entries(times)) {
        const r=stageTotals[key]??={wholeMs:0,alwaysHitMs:0,hitWeightedMs:0};
        r.wholeMs+=exclusiveMs/67;
        if(hits===n)r.alwaysHitMs+=exclusiveMs/67;
        r.hitWeightedMs+=exclusiveMs*hits/n/67;
      }
      if(hits===n)alwaysHitSources++;
      fullHits+=hits;totalDraws+=n;
    }
    out.cascades[light]={totalDraws,fullHits,alwaysHitSources,totalSources:weighted.size,stageTotals};
  }
  return out;
}
if(process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const inputs=process.argv.slice(2);
  const read=async arm=>inputs.length?JSON.parse(await readFile(path.join(arm,'trace-foreground.json'))):
    JSON.parse(gunzipSync(await readFile(new URL('../../docs/media/coastal-d1c0706/station-shadow-work/'+arm+'-trace-foreground.json.gz',import.meta.url))));
  const [a,b]=await Promise.all((inputs.length?inputs:['identity','stages']).map(read));
  console.log(JSON.stringify(joinShadowCost(a,b),null,2));
}
