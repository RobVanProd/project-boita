"""Check the selected eight-coefficient transfer in RGB with half-float receiver attributes."""
import argparse
import gzip
import importlib.util
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np

from cabin_sky import sky

def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module

def main(a):
    spatial=load("pane-spatial");basis=load("sky-transfer")
    recipe=json.loads((a.registered/"street-registration.json").read_bytes())
    base=np.load(a.plans/"42/ray-plan.npz")
    hero=base["hero"].T.reshape(-1);grid=(32,16);K=512
    initial=basis.sectors(base["direction"],hero,*grid)
    ids,w=spatial.coefficients(base["witness"],base["launched"],base["lens"],base["oldCenters"],initial,K)
    left,singular,right=np.linalg.svd(w,full_matrices=False)
    u=left[:,:8].astype("<f2");lamps=(singular[:8,None]*right[:8]).astype("<f4")
    with ZipFile(a.evidence/"cycles-noon.zip") as z:
        files=[n for n in sorted(z.namelist()) if n.startswith("street-sky-")]
        ref=np.mean([np.array([s["rgb"] for s in json.loads(z.read(n))["rows"]]) for n in files],axis=0)
    results=[]
    for time in [42,101.5]:
        directory=a.plans/str(time);p=np.load(directory/"ray-plan.npz")
        if not np.array_equal(p["frozenoldCenters"],base["oldCenters"]):
            raise ValueError("Original window identity changed")
        b=basis.sectors(p["probe"],p["hero"].T.ravel(),*grid);n=np.bincount(b,minlength=K)
        for weather,cfg in recipe["weather"].items():
            m=np.load(directory/(weather+"-all.npz"))
            h=np.load(a.hits/f"hits-{time}-{weather}.npz")
            light=sky(p["probe"].astype(float),cfg)
            field=np.stack([[np.bincount(b,weights=light[:,ch]*mask,minlength=K)/n for ch in range(3)]
                             for mask in m["exterior"][:4]]).transpose(0,2,1).reshape(-1,3)
            radiance=field[ids]
            full=w@radiance
            coefficients=lamps@radiance.astype("<f4")
            hdr=u.astype("<f4")@coefficients
            original=sky(p["direction"].astype(float),cfg)
            cut=np.concatenate([h["V5"],h["V7"]]);wi=p["lens"]*cut
            target=np.stack([spatial.aggregate(p["witness"],p["launched"],wi*original[:,ch]) for ch in range(3)],axis=1)
            for view,sl in [("V5",slice(0,16)),("V7",slice(16,None))]:
                def measure(pred,goal):
                    return {"luminance":spatial.stats(goal@spatial.Y,pred@spatial.Y),
                            "RGB":[spatial.stats(goal[:,i],pred[:,i]) for i in range(3)]}
                r={"time":time,"weather":weather,"view":view,"full":measure(full[sl],target[sl]),
                   "eight":measure(hdr[sl],target[sl]),"minimumRGB":float(hdr[sl].min()),
                   "uniformRGB":coefficients.tolist(),"points":[{"ref":original_ref.tolist(),"estimate":est.tolist()}
                    for original_ref,est in zip(target[sl],hdr[sl])]}
                if time==42 and weather=="noon":r["cycles"]=measure(hdr[sl],ref[sl])
                results.append(r)
    a.output.write_text(json.dumps(dict(sectors=K,windows=4,factors=8,originalGeometrySamples=36,
        nonzeroColumns=int(len(ids)),receiverStorage="float16",uniformStorage="float32",results=results),separators=(",",":"))+"\n")
    if a.weights:
        np.savez_compressed(a.weights,keys=ids.astype("<u2"),surface=u,environment=lamps)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ["registered","plans","hits","evidence","output"]:parser.add_argument(arg,type=Path)
    parser.add_argument("--weights",type=Path)
    main(parser.parse_args())
