"""Make equal-scale crops around the registered face and neck from the verified ordinary frames."""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("registration",type=Path)
p.add_argument("native",type=Path)
p.add_argument("output",type=Path)
a=p.parse_args()
s=json.loads(a.registration.read_text())
w,h=384,260
side,top=90,46
im=Image.new("RGB",(side+4*w,top+3*h),(25,29,31))
draw=ImageDraw.Draw(im)
try:
    font=ImageFont.truetype("segoeui.ttf",18)
except OSError:
    font=ImageFont.load_default()
for j,v in enumerate(s["views"]):
    anchor="side" if v["id"]=="V5" else "through glass"
    draw.text((side+j*w+8,12),f"{v['id']} {anchor}   {v['time']} s",font=font,fill="white")
    xy=[r["pixel"] for r in v["receivers"] if r["visible"]]
    cx=round((min(p[0] for p in xy)+max(p[0] for p in xy))/2)
    cy=round((min(p[1] for p in xy)+max(p[1] for p in xy))/2)
    for i,weather in enumerate(["noon","overcast","sunset"]):
        label=f'{v["id"]}-{v["time"]}-{weather}'
        f=a.native/(label+".png")
        if hashlib.sha256(f.read_bytes()).hexdigest()!=json.loads((a.native/(label+".json")).read_text())["frameSHA256"]:
            raise ValueError(label)
        frame=Image.open(f).convert("RGB")
        if frame.size!=(1920,1080):raise ValueError(frame.size)
        crop=frame.crop((cx-w//2,cy-h//2,cx+w//2,cy+h//2))
        im.paste(crop,(side+j*w,top+i*h))
        if j==0:draw.text((8,top+i*h+8),weather.title(),font=font,fill="white")
im.save(a.output,quality=92,subsampling=0,optimize=True)
