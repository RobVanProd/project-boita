"""Plot the actual production cabin capture beside the registered unit-diffuse results."""
import argparse
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("receipt", type=Path)
parser.add_argument("native", type=Path)
parser.add_argument("out", type=Path)
a = parser.parse_args()
receipt = json.loads(a.receipt.read_bytes())
case = next(c for c in receipt["cases"] if c["view"] == "V7" and c["time"] == 42 and c["weather"] == "noon")
rows = case["samples"]
styles = [("before", "Shell and street", "#c57935", "o"), ("withSpectacles", "With eyewear", "#157266", "o"),
          ("cycles", "Cycles", "#2f3741", "x")]
fig, (photo, plot) = plt.subplots(1, 2, figsize=(10.2, 4.15), gridspec_kw={"width_ratios": [.85, 1.7]})
fig.subplots_adjust(top=.79, bottom=.20, left=.025, right=.98, wspace=.39)
fig.suptitle("Daylight beneath the driver’s glasses", x=.026, y=.98, ha="left", fontsize=18, fontweight="semibold")
fig.text(.027,.87,"V7 front view  ·  Clear noon  ·  42 s  ·  20 matched skin locations",fontsize=10,color="#454e55")
img = Image.open(a.native)
x0, y0, x1, y1 = 847, 337, 1065, 559
photo.imshow(img.crop((x0, y0, x1, y1)))
for p in rows:
    x,y=p["pixel"]
    photo.plot(x-x0,y-y0,"o",markersize=4,markerfacecolor="none",markeredgewidth=1,
               markeredgecolor="#fff3be" if "cheek" in p["region"] else "white")
photo.axis("off")
photo.set_title("Ordinary WebGPU capture",fontsize=10.5,pad=6)
groups=list(dict.fromkeys(s["region"] for s in rows))
for i,g in enumerate(groups):
    rr=[s for s in rows if s["region"]==g]
    vals=[np.mean([v[key] for v in rr]) for key,*_ in styles]
    plot.plot([min(vals),max(vals)],[i,i],color="#c4cbd0",lw=2,zorder=1)
    for (key,label,color,marker),x in zip(styles,vals):
        plot.scatter(x,i,c=color,marker=marker,s=55 if marker=="x" else 43,label=label if i==0 else None,zorder=4)
plot.set_yticks(range(len(groups)),["Forehead","Left cheek","Right cheek","Chin","Neck"])
plot.invert_yaxis()
plot.set_xlabel("Mean direct-sky luminance on a unit diffuse surface")
plot.set_xlim(left=0)
plot.grid(axis="x",color="#e2e6e8",linewidth=.7)
for side in ["top","right","left"]:plot.spines[side].set_visible(False)
plot.tick_params(axis="y",length=0,pad=5)
plot.legend(loc="upper left",bbox_to_anchor=(-.035,-.23),frameon=False,ncol=3,fontsize=9,columnspacing=1.3)
fig.savefig(a.out,dpi=150,bbox_inches="tight",facecolor="white")
