"""Score the physical direct-sky experiment with its independently registered native receivers."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np


def read(file):
    return json.loads(file.read_bytes())


def values(case, name):
    return np.asarray([r["rgba"][:3] for r in case["samples"][name]])


def compare(estimate, target):
    target=np.asarray(target)
    delta=estimate-target
    return dict(mean=float(estimate.mean()),targetMean=float(target.mean()),
                bias=float(delta.sum()/target.sum()),absolute=float(abs(delta).sum()/target.sum()))


def main(args):
    luma=np.array([.2126,.7152,.0722])
    setup=read(args.fit)
    output=[]
    rgb_targets={}
    if args.rgb:
        for case in json.loads(gzip.decompress(args.rgb.read_bytes()))['results']:
            rgb_targets[(case['view'],case['time'],case['weather'])]=np.asarray([p['ref'] for p in case['points']])
    by_state={}
    for spec in setup["metrics"]:
        label=f"{spec['view']}-{spec['time']}-{spec['weather']}"
        path=args.trial/(label+".json")
        if not path.exists():continue
        native=read(path)
        if native["label"]!=label or native["trialAttributes"]!=[53052]:raise ValueError(label)
        skin=values(native,"unitSky")@luma
        row=dict(label=label,bundle=native['bundle'],commit=native['commit'],
                 expectedVsNative=compare(skin,spec['predicted']),pathVsNative=compare(skin,spec['target']),
                 receiverCount=len(skin),minChannel=float(values(native,'unitSky').min()))
        rgb=rgb_targets.get((spec['view'],spec['time'],spec['weather']))
        if rgb is not None:
            row['pathVsNativeRGB']=[compare(values(native,'unitSky')[:,k],rgb[:,k]) for k in range(3)]
        state=(spec['time'],spec['weather'])
        grips=native["grips"]
        if state in by_state and grips!=by_state[state]:raise ValueError(f"Grip changes between cameras: {state}")
        by_state[state]=grips
        if args.stock and (args.stock/path.name).exists():
            stock=read(args.stock/path.name)
            if stock['trialAttributes']!=[0] or native['grips']!=stock['grips'] or native['subject']!=stock['subject']:raise ValueError(f"Grip or skin changed {label}")
            if (stock['camera'],stock['lens'],sorted(stock['resources']),stock['bundle'])!=(native['camera'],native['lens'],sorted(native['resources']),native['bundle']):
                raise ValueError(f"Unmatched ordinary state {label}")
            stable={}
            for channel in ['albedo','normals','direct','reflections','unitDirect']:
                stable[channel]=float(abs(values(native,channel)-values(stock,channel)).max())
            stock_bounce=values(stock,'unitIndirect')-values(stock,'unitSky')
            trial_bounce=values(native,'unitIndirect')-values(native,'unitSky')
            row.update(stableMax=stable,gripSHA256=[h['sha256'] for h in grips],
                       maxBounceDifference=float(abs(stock_bounce-trial_bounce).max()),
                       stock=compare(values(stock,'unitSky')@luma,spec['target']),
                       stockBeautyMean=float((values(stock,'beauty-opaque')@luma).mean()),
                       trialBeautyMean=float((values(native,'beauty-opaque')@luma).mean()))
        output.append(row)
    if not output:raise ValueError("No registered hardware cases.")
    args.output.write_text(json.dumps(output,indent=2)+"\n")
    print("Registered cases",len(output),"worst absolute error",max(row['pathVsNative']['absolute'] for row in output),
          "largest discrepancy from packed CPU",max(row['expectedVsNative']['absolute'] for row in output))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['fit','trial','output']:p.add_argument(name,type=Path)
    p.add_argument('--stock',type=Path)
    p.add_argument('--rgb',type=Path)
    main(p.parse_args())


