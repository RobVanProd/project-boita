"""Draw the registered native diagnostic stages and linear Cycles reference."""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from review import display
from exr import layer_rgb,read_exr
p=argparse.ArgumentParser(description=__doc__);p.add_argument("frozen",type=Path);p.add_argument("old",type=Path);p.add_argument("trial",type=Path);p.add_argument("refs",type=Path);p.add_argument("out",type=Path)
a=p.parse_args()
canvas=Image.new("RGB",(1280,660),"#142421");draw=ImageDraw.Draw(canvas)
font=ImageFont.load_default(size=16)
for i,h in enumerate(("Released","Directional field + fitted cutout","Offline per-corner return","Cycles 1,024 spp, two seeds")):draw.text((i*320+6,7),h,font=font)
for row,light in enumerate(("back","front","overcast")):
 exposure=json.loads((a.frozen/light/"data.json").read_text())["exposure"]
 y=34+row*208
 draw.text((6,y),{"back":"Backlit noon","front":"Front-lit noon","overcast":"Overcast"}[light],font=font)
 def data(d,k):return np.fromfile(d/light/(k+".f32"),"<f4").reshape(180,320,4)[:,:,:3]
 ref=np.mean([layer_rgb(read_exr(a.refs/light/f"full-1024-{s}/reference.exr"),"Combined") for s in (17,83)],0)
 for i,r in enumerate([data(a.old,"mid-composite"),data(a.trial,"mid-composite"),data(a.trial,"vertex-composite"),ref]):
  canvas.paste(Image.fromarray(np.uint8(255*np.clip(display(r,exposure),0,1)+.5)),(320*i,y+22))
canvas.save(a.out,quality=93,subsampling=0)
