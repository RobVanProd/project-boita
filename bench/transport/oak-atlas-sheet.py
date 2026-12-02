"""Display the registered linear wood controls and the two-seed Cycles mean."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from exr import read_exr, layer_rgb
from review import display

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("candidate", type=Path)
p.add_argument("references", type=Path)
p.add_argument("fixtures", type=Path)
p.add_argument("destination", type=Path)
p.add_argument("--lights",nargs="+",choices=("back","front","overcast"),default=["back","front","overcast"])
p.add_argument("--samples",type=int,help="Reference samples per seed; defaults to each isolated fixture's converged count")
p.add_argument("--native-only",action="store_true",help="Show the three native controls while the independent street reference converges")
p.add_argument("--stage",choices=("composite","resolved","resolved-clear"),default="composite")
a = p.parse_args()
font = ImageFont.truetype("arial.ttf", 16)
sheet = Image.new("RGB", ((3 if a.native_only else 4)*320, len(a.lights)*212+32), "#14171b")
draw = ImageDraw.Draw(sheet)
headers = ["Spatial probe field", "Surface transfer plus SSGI", "Surface transfer, receiver corrected", "Cycles reference"]
if a.stage=="resolved-clear":
    headers=["Probe field, clear air","Surface transfer plus SSGI","Transfer, receiver corrected","Cycles, same clear air"]
for column, header in enumerate(headers[:3] if a.native_only else headers):
    draw.text((column*320+6, 7), header, fill="white", font=font)
for row, light in enumerate(a.lights):
    n = a.samples or (1024 if light == "front" else 2048)
    factor = json.loads((a.fixtures/light/"scene.json").read_text())["lighting"]["displayExposure"]
    values = [np.fromfile(a.candidate/light/(name+"-"+a.stage+".f32"),"<f4").reshape(180,320,4)[...,:3]
              for name in ("mid", "atlas", "atlas-complete")]
    if not a.native_only:
        refs=[layer_rgb(read_exr(a.references/light/f"full-{n}-{s}/reference.exr"),"Combined") for s in (17,83)]
        values.append(np.mean(refs,axis=0))
    draw.text((6, 32+row*212+6), {"back":"Backlit noon","front":"Front-lit noon","overcast":"Overcast"}[light], fill="#d6dce0", font=font)
    for col, value in enumerate(values):
        image=Image.fromarray((255*display(value,factor)+.5).astype(np.uint8))
        sheet.paste(image,(col*320,32+row*212+32))
a.destination.parent.mkdir(parents=True,exist_ok=True)
sheet.save(a.destination, quality=94,subsampling=0)
