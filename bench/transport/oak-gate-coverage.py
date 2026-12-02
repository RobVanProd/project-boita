"""Score each frozen crown region and ensure the coverage control retains wood occlusion."""
import argparse, csv
from pathlib import Path
import numpy as np
from exr import read_exr,layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("candidate",type=Path)
p.add_argument("coverage",type=Path)
p.add_argument("registered",type=Path)
p.add_argument("output",type=Path)
p.add_argument("--lights",nargs="+",default=["back","front","overcast","quarter"])
p.add_argument("--prefix",default="mid")
p.add_argument("--resolved",action="store_true",help="Compare the stationary temporal matte against the integrated reference")
p.add_argument("--stage",choices=["scene","preAA","resolved","resolved-mean","resolved-cycle"])
a=p.parse_args()
rows=[]
for light in a.lights:
    path=a.coverage/light
    refs=[read_exr(path/f"coverage-256-{seed}/reference.exr") for seed in (17,83)]
    primary_changes = None
    if light != "quarter":
        ids=read_exr(a.registered/light/"cycles-17/reference.exr")["transport.Material Index.X"]
        primary_changes = []
        for record in refs:
            actual = record["transport.Material Index.X"]
            if not np.array_equal(ids == 1, actual == 1):
                raise ValueError("Coverage control changed primary wood silhouette in "+light)
            primary_changes.append(int(np.count_nonzero(ids != actual)))
    # Unit-emitting leaves carry the occupancy signal. The historical Combined
    # output also includes light reflected by bark and ground underneath them.
    rgb=[layer_rgb(record,"Emission") for record in refs]
    if any(abs(im.max(-1)-im.min(-1)).max()>1e-6 or im.min()<-1e-6 or im.max()>1.000001 for im in rgb):
        raise ValueError('Reference emission is not neutral unit coverage')
    r=[im[:,:,0] for im in rgb]
    target=np.mean(r,axis=0)
    def get(k):
        return np.fromfile(a.candidate/light/(a.prefix+"-"+k+".f32"),"<f4").reshape(180,320,4)[:,:,:3]
    if a.resolved or a.stage:
        matte=get("coverage-"+(a.stage or "resolved"))
        if np.abs(matte.max(-1)-matte.min(-1)).max()>.001 or matte.min()<-.001 or matte.max()>1.001:
            raise ValueError("Temporal matte contains non-coverage output")
        sample=matte[:,:,0].clip(0,1)
    else:
        sample=(get("albedo")!=get("without-leaves")).any(-1)
    clip=lambda im,x:im[:110,x:x+160]
    for name,x in [("left",0),("right",160)]:
        native=clip(sample,x);reference=clip(target,x)
        row=dict(light=light,region=name,pixels=native.size,nativeFraction=float(native.mean()),
            referenceFraction=float(reference.mean()),primaryIDDifferences=primary_changes,coverageDeltaPoints=float(100*(native-reference).mean()),
            silhouetteIoU=float(np.minimum(native,reference).sum()/np.maximum(native,reference).sum()),
            seedDeltaPoints=float(100*abs(clip(r[0]-r[1],x).mean())))
        rows.append(row)
        print(light,name,round(row["coverageDeltaPoints"],3),round(row["silhouetteIoU"],3))
a.output.parent.mkdir(parents=True,exist_ok=True)
with a.output.open("w",newline="") as file:
    w=csv.DictWriter(file,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
