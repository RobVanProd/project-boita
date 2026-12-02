"""Check whether the settled street fog difference follows its recorded directional airlight law."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image

from exr import read_exr, layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("native",type=Path)
p.add_argument("reference",type=Path)
p.add_argument("masks",type=Path)
p.add_argument("output",type=Path)
p.add_argument("--lights",nargs="+",default=["back"])
p.add_argument("--samples",type=int,default=1024)
a=p.parse_args()
rows=[]
luma=np.array([.2126,.7152,.0722])
angles=np.arange(8)*np.pi/4
directions=np.stack((np.cos(angles),np.sin(angles)))
for light in a.lights:
    native=a.native/light
    receipt=json.loads((native/"native.json").read_text())
    if not receipt["ordinaryStreet"]:raise ValueError("Requires the actual street")
    bark=np.asarray(Image.open(a.masks/f"{light}-bark.png"))>0
    for settings in receipt["settings"]:
        mode=settings["name"]
        if not settings["clearAirPair"]:raise ValueError("Missing registered fog pair")
        phases=settings["atmospherePhase"]
        if phases["ssgiFrames"]!=64 or len(phases["ssgiPhase"])!=64:raise ValueError("Unmatched temporal sequence")
        horizon=np.array(settings["atmosphere"]["horizonRGB"])
        extinction=settings["atmosphere"]["extinction"]
        if horizon.shape!=(8,3) or extinction<=0:raise ValueError("Invalid active sky sectors")
        cam=np.array(settings["camera"]).reshape(4,4).T[:3,3]
        def native_y(stage):
            values=np.fromfile(native/f"{mode}-{stage}.f32","<f4").reshape(180,320,4)[...,:3]
            return values@luma
        observed=native_y("resolved")-native_y("resolved-clear")
        calculated=[]
        for seed in (17,83):
            data=read_exr(a.reference/light/f"full-{a.samples}-{seed}"/"reference.exr")
            position=layer_rgb(data,"Position")[:,:,[0,2,1]].copy()
            position[:,:,2]*=-1
            view=position-cam
            dist=np.linalg.norm(view,axis=-1)
            xz=view[:,:,[0,2]]
            rays=xz/np.maximum(np.linalg.norm(xz,axis=-1,keepdims=True),.0001)
            weights=np.maximum(rays@directions,0)**8
            airlight=(weights@horizon)/np.maximum(weights.sum(-1,keepdims=True),.0001)
            throughput=np.exp(-dist*extinction)
            # Position is a resolved pass. Keep the raw paired reference score separate
            # from this estimate, especially for subpixel wood/sky boundaries.
            calculated.append(((airlight-layer_rgb(data,"Combined"))@luma)*(1-throughput))
        expected=np.mean(calculated,axis=0)
        for name,region in (("all",bark),("upper",bark&(np.arange(180)[:,None]<90)),("lower",bark&(np.arange(180)[:,None]>=90))):
            rows.append(dict(view=light,material=mode,region=name,pixels=int(region.sum()),
                density=extinction,measuredDeltaY=observed[region].mean(),modeledDeltaY=expected[region].mean(),
                residualY=(observed-expected)[region].mean(),meanAbsoluteResidualY=abs(observed-expected)[region].mean()))
a.output.parent.mkdir(parents=True,exist_ok=True)
with a.output.open("w",newline="") as dest:
    writer=csv.DictWriter(dest,fieldnames=rows[0])
    writer.writeheader()
    writer.writerows(rows)
