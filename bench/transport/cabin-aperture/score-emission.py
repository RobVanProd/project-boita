"""Subtract independently measured authored emission before comparing native direct sky."""
import argparse
import json
from pathlib import Path

import numpy as np


def load(directory,component,seed):
    return json.loads((directory/f'street-{component}-1024-{seed}.json').read_bytes())


def main(a):
    report={}
    y=np.array([.2126,.7152,.0722])
    for view in ['V5','V7']:
        native=json.loads((a.native/f'{view}-42-noon.json').read_bytes())
        actual=np.asarray([s['rgba'][:3] for s in native['samples']['unitSky']])@y
        seeds=[]
        for seed in [17,83]:
            ref=load(a.intact,'sky',seed)
            direct=load(a.emitters,'emitters-direct',seed)
            indirect=load(a.emitters,'emitters-indirect',seed)
            b=load(a.intact,'bounce',seed)
            if any(k['source']['worldEnabled'] or k['source']['sunEnergy']!=0 for k in [direct,indirect]):
                raise ValueError('An emissive-only run includes exterior illumination.')
            for item in [direct,indirect,b]:
                if any(ref['source'][k]!=item['source'][k] for k in ['worldSHA256','glassMaterials','donorSHA256','textureHashes']):
                    raise ValueError('Different registered lighting or geometry')
            def samples(r):
                return np.asarray([s['rgb'] for s in r['rows'] if s['id'].startswith(view+'/')])@y
            sun_off=samples(ref);e=samples(direct);ei=samples(indirect);base=samples(b)
            true=sun_off-e
            seeds.append(dict(seed=seed,sunOffDirectMean=float(sun_off.mean()),directEmissionMean=float(e.mean()),
                directEmissionFraction=float(e.sum()/sun_off.sum()),skyOnlyMean=float(true.mean()),skyOnlySamples=true.tolist(),
                sunOffIndirectMean=float(base.mean()),indirectEmissionMean=float(ei.mean()),indirectEmissionFraction=float(ei.sum()/base.sum())))
        target=np.mean([x['skyOnlySamples'] for x in seeds],axis=0);d=actual-target
        report[view]=dict(seeds=seeds,nativeMean=float(actual.mean()),correctedCyclesMean=float(target.mean()),
                          signedBias=float(d.sum()/target.sum()),normalizedAbsolute=float(abs(d).sum()/target.sum()))
    a.out.write_text(json.dumps(report,indent=2)+'\n')
    print([(v,round(100*r['signedBias'],2),round(r['normalizedAbsolute']*100,2)) for v,r in report.items()])


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['native','intact','emitters','out']:p.add_argument(name,type=Path)
    main(p.parse_args())
