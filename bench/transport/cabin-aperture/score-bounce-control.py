"""Attribute two-seed registered noon return to paths involving opaque hero surfaces."""
import argparse
import json
from pathlib import Path
import numpy as np


def load(directory,prefix,component,seed):
    j=json.loads((directory/f"{prefix}street-{component}-1024-{seed}.json").read_bytes())
    assert (j['mode'],j['component'],j['samples'],j['seed'],j['bounces'])==('street',component,1024,seed,8)
    return j


def main(a):
    key=['worldSHA256','textureHashes','glassMaterials','glassObjects','donorSHA256','registeredPhase']
    y=np.asarray([.2126,.7152,.0722]);controls=[];branches=[]
    for seed in [17,83]:
        modes={}
        for c in ['sky','bounce','bounce-with-sun','emitters-direct','emitters-indirect']:
            original=a.emitters if c.startswith('emitters-') else a.intact
            intact=load(original,'',c,seed);black=load(a.black,'absorbing-hero-',c,seed)
            if any(intact['source'][k]!=black['source'][k] for k in key):raise ValueError('Mismatched reference inputs')
            if len({m['slot'] for m in black['source']['opaqueHeroAbsorbers']})!=31:raise ValueError('Missing absorber')
            for i,(r,s) in enumerate(zip(intact['rows'],black['rows'],strict=True)):
                if any(r[k]!=s[k] for k in ['id','point','normal','geometric']):raise ValueError(f'Changed receiver {i}')
            modes[c]=(intact,black)
        for view in ['V5','V7']:
            def values(mode):
                return np.array([r['rgb'] for r in mode['rows'] if r['id'].startswith(view+'/')])@y
            direct,black_direct=map(values,modes['sky'])
            emit_direct,emit_black_direct=map(values,modes['emitters-direct'])
            direct_sky=direct-emit_direct
            black_sky=black_direct-emit_black_direct
            controls.append(dict(view=view,seed=seed,intactMean=float(direct.mean()),absorberMean=float(black_direct.mean()),
                                 normalizedAbsolute=float(abs(black_direct-direct).sum()/direct.sum()),
                                 emitterDirectMean=float(emit_direct.mean()),correctedSkyDirectMean=float(direct_sky.mean()),
                                 correctedSkyDirectNormalizedAbsolute=float(abs(black_sky-direct_sky).sum()/direct_sky.sum()),
                                 correctedSkyDirectPerPoint=direct_sky.tolist()))
            b,b_ext=map(values,modes['bounce']);all_b,all_ext=map(values,modes['bounce-with-sun'])
            e,e_ext=map(values,modes['emitters-indirect'])
            for name,total,external in [('all',all_b,all_ext),('skyAndAuthoredEmitters',b,b_ext),
                                       ('skyOnly',b-e,b_ext-e_ext),('emittersOnly',e,e_ext),
                                       ('sunOnly',all_b-b,all_ext-b_ext)]:
                body=total-external
                branches.append(dict(view=view,seed=seed,source=name,totalMean=float(total.mean()),
                    returnWithoutOpaqueHeroReflection=float(external.mean()),returnThroughOpaqueHeroReflection=float(body.mean()),
                    signedFractionThroughOpaqueHeroReflection=float(body.sum()/total.sum()) if total.sum()>1e-8 else None,sampleDifferences=body.tolist()))
    a.out.write_text(json.dumps(dict(directControl=controls,sourceContributions=branches),indent=2)+'\n')


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['intact','emitters','black','out']:p.add_argument(name,type=Path)
    main(p.parse_args())
