"""Check synchronization and decoded frame changes across a matched five-second oak replay."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
import numpy as np

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("captures",type=Path)
parser.add_argument("output",type=Path)
parser.add_argument('--previous',type=Path,help='Compare a prior fitted production replay with the fitted candidate')
a=parser.parse_args()
poses=[]
results={}
pairs = {"previous": a.previous, "candidate": a.captures/"fitted"/"back"} if a.previous else {
    variant: a.captures/variant/"back" for variant in ("raw","fitted")}
for variant,path in pairs.items():
    p=json.loads((path/"orbit-exact-poses.json").read_text())
    poses.append([{k:v for k,v in item.items() if k!="elapsed"} for item in p])
    source=path/"orbit-exact.ivf"
    image_bytes=1920*1080
    score={"stationary":[],"orbit":[]}
    with subprocess.Popen(["ffmpeg","-v","error","-threads","2","-i",str(source),"-pix_fmt","gray",
                           "-f","rawvideo","-"],stdout=subprocess.PIPE) as proc:
        previous=None
        for i in range(len(p)):
            data=proc.stdout.read(image_bytes)
            if len(data)!=image_bytes:
                raise ValueError(f"Missing frame {i}")
            image=np.frombuffer(data,np.uint8).reshape(1080,1920)[:660].astype(np.int16)
            if previous is not None:
                delta=np.abs(image-previous)
                group="stationary" if p[i]["angle"]==0 else "orbit"
                score[group].append([float(delta.mean()),float((delta>32).mean()),float(np.percentile(delta,95))])
            previous=image
        if proc.stdout.read(1) or proc.wait():
            raise ValueError("Invalid encoded sequence")
    results[variant]={"sourceSHA256":hashlib.sha256(source.read_bytes()).hexdigest(),
        "frames":len(p),"width":1920,"height":1080,"analysisRegion":[0,0,1920,660],
        "metrics":{key:dict(intervals=len(values),meanAbsDelta=float(np.mean(values,axis=0)[0]),
            meanShareOver32=float(np.mean(values,axis=0)[1]),meanOfPerFrameP95=float(np.mean(values,axis=0)[2]))
            for key,values in score.items()}}
if poses[0]!=poses[1] or len(poses[0])!=120:
    raise ValueError("Camera, clock, simulation or frame count changed between variants")
results["posesSHA256"]=hashlib.sha256(json.dumps(poses[0],sort_keys=True).encode()).hexdigest()
a.output.parent.mkdir(parents=True,exist_ok=True)
a.output.write_text(json.dumps(results,indent=2)+"\n",encoding="utf8")
print(json.dumps(results))
