"""Compare registered crown coverage with the two Cycles sampling seeds."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from exr import read_exr, layer_rgb

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("root", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--audit", type=Path, help="Write coverage and the old Combined-pass contamination for every frozen rectangle.")
parser.add_argument("--black-control",type=Path,help="Read an independently rendered literal-absorber control.")
args = parser.parse_args()

captures = {
    "primary": ("forward-mattes", "scene"), "ordinary": ("forward-mattes", "resolved"),
    "ordinaryReversed": ("inverse-mattes", "resolved"), "linear": ("linear-forward", "resolved"),
    "linearReversed": ("linear-inverse", "resolved"),
}
header = ImageFont.truetype("arial.ttf", 17)
labels = ImageFont.truetype("arial.ttf", 14)
sheet = Image.new("RGB", (1280, 462), "#171b20")
draw = ImageDraw.Draw(sheet)
for col, heading in enumerate(("Cycles • 2 independent seeds", "WebGPU • primary coverage",
                               "WebGPU • ordinary resolve", "WebGPU • linear-weight resolve")):
    draw.text((col*320+6,8), heading, font=header, fill="white")

rows = []
for light in ("back","front","quarter","overcast"):
    coverage = args.root/"coverage-opaque-control"/light
    references = [read_exr(coverage/f"coverage-256-{seed}"/"reference.exr") for seed in (17,83)]
    target = np.mean([layer_rgb(im,"Emission")[...,0] for im in references],axis=0)
    old = np.mean([layer_rgb(im,"Combined")[...,0] for im in references],axis=0)
    pure = None
    if args.black_control:
        seeds=[]
        for seed in (17,83):
            folder=args.black_control/light/f"coverage-256-{seed}"
            metadata=json.loads((folder/"render.json").read_text())
            if not metadata["coverageOpaqueBlack"] or metadata["seed"]!=seed or metadata["samples"]!=256:
                raise ValueError(f"Wrong absorber control in {folder}")
            control=read_exr(folder/"reference.exr")
            combined=layer_rgb(control,"Combined")
            pure_emission=layer_rgb(control,"Emission")
            if np.abs(combined-pure_emission).max()>1e-6:
                raise ValueError(f"Absorber matte contains reflected light in {folder}")
            seeds.append(combined[...,0])
        pure=np.mean(seeds,axis=0)
    images = {}
    for name,(folder,stage) in captures.items():
        source = args.root/folder/"fitted"/light/f"mid-coverage-{stage}.f32"
        images[name] = np.fromfile(source,"<f4").reshape(180,320,4)[...,0]
    for side,x in (("left",0),("right",160)):
        rect = np.s_[:110,x:x+160]
        row = dict(light=light,side=side,emissionFraction=target[rect].mean(),
                   historicalCombinedFraction=old[rect].mean(),extraCombinedPoints=100*(old-target)[rect].mean())
        row.update({name+"DeltaPoints":100*(image-target)[rect].mean() for name,image in images.items()})
        if pure is not None:
            row["literalAbsorberFraction"]=pure[rect].mean()
            row["absorberMinusArchivedEmissionPoints"]=100*(pure-target)[rect].mean()
            row["absorberMaximumPixelDifference"]=abs(pure-target)[rect].max()
        rows.append(row)

    if light not in ("back","quarter"):
        continue
    y = 34 if light=="back" else 248
    for col,name in enumerate(("reference","primary","ordinary","linear")):
        image = target if name=="reference" else images[name]
        sheet.paste(Image.fromarray(np.rint(np.clip(image,0,1)*255).astype("uint8")),(col*320,y))
        if name=="reference":
            caption = "Backlit noon" if light=="back" else "Quarter view"
        else:
            delta = 100*(image-target)
            caption = f"L {delta[:110,:160].mean():+.2f} pp    R {delta[:110,160:].mean():+.2f} pp"
        draw.text((col*320+6,y+184), caption, font=labels, fill="#d8dee4")

args.output.parent.mkdir(parents=True,exist_ok=True)
sheet.save(args.output)
if args.audit:
    args.audit.parent.mkdir(parents=True,exist_ok=True)
    with args.audit.open("w",newline="") as f:
        table = csv.DictWriter(f,fieldnames=rows[0])
        table.writeheader()
        table.writerows(rows)
