import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

/** Estimate which measured object work belongs to repeatable native commands on the same named mesh. */
export function joinShadowCost(identity,timing) {
  if (identity.bundle!==timing.bundle || identity.settings.commit!==timing.settings.commit ||
    identity.audit.mode!=='identity' || timing.audit.mode!=='stages' ||
    JSON.stringify(identity.witnesses)!==JSON.stringify(timing.witnesses))throw Error('Mismatched native arms');
  const out={source:identity.settings.commit,bundle:identity.bundle,frames:67,cascades:{}};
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
    for(const [mesh,[n,hits]] of weighted) {
      const a=identity.audit.meshes[mesh],b=timing.audit.meshes[mesh];
      if(!a || !b || JSON.stringify(a)!==JSON.stringify(b))throw Error('Mesh identity differs across arms');
      const times=timing.audit.holdoutObjectTimes[light]?.[mesh];
      if(!times || times.renderObject[0]!==n)throw Error('Object timing has a different callback count');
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
  const read=async folder=>JSON.parse(await readFile(path.join(folder,'trace-foreground.json')));
  const [a,b]=await Promise.all(process.argv.slice(2).map(read));
  console.log(JSON.stringify(joinShadowCost(a,b),null,2));
}
