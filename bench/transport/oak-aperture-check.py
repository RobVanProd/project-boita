"""Prove a camera-only sampling stop preserves the full camera on every registered wood pixel."""
import argparse, hashlib, json
from pathlib import Path

import numpy as np
from PIL import Image
from exr import read_exr,layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("reference",type=Path)
p.add_argument("mask",type=Path)
p.add_argument("output",type=Path)
p.add_argument("--light",default="back")
p.add_argument("--samples",type=int,default=16)
p.add_argument("--seed",type=int,default=17)
a=p.parse_args()
mask=np.asarray(Image.open(a.mask))>0
base=a.reference/a.light
full=base/f"full-{a.samples}-{a.seed}"
window=base/f"wood-{a.samples}-{a.seed}"
f=json.loads((full/"render.json").read_text())
w=json.loads((window/"render.json").read_text())
data=w["sampleAperture"]
if data["maskSHA256"]!=hashlib.sha256(a.mask.read_bytes()).hexdigest() or data["pixels"]!=int(mask.sum()):
    raise ValueError("Aperture did not retain the exact original mask")
for k,v in f.items():
    if k!="seconds" and w.get(k)!=v:raise ValueError("The calibration rendered different "+k)
frame=read_exr(full/"reference.exr")
stopped=read_exr(window/"reference.exr")
if set(frame)!=set(stopped):raise ValueError("Render passes differ")
errors={k:float(np.max(abs(frame[k][mask]-stopped[k][mask]))) for k in frame}
value={"view":a.light,"samples":a.samples,"seed":a.seed,"aperture":data,"world":w["sourceContentSHA256"],
       "geometry":w["geometrySHA256"],"maxErrors":errors,"identical":all(e==0 for e in errors.values())}
a.output.parent.mkdir(parents=True,exist_ok=True)
a.output.write_text(json.dumps(value,indent=2)+"\n",encoding="utf8")
if not value["identical"]:raise ValueError("The aperture changed the registered pixels; see the saved errors")
print("Identical evaluated channels",len(errors),"on all",int(mask.sum()),"registered pixels")
