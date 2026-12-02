"""Compose four photographed oak sprays from the existing CC0 Island Tree 02 leaf scan."""
import argparse
import json
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

root=Path(__file__).resolve().parents[1]
source=Image.open(root/'public/assets/vegetation/island_tree_02/textures/island_tree_02_leaves_rgba_1k.png').convert('RGBA')
blades=[source.crop(box) for box in [(167,19,348,402),(709,19,838,424),(368,31,497,371),(528,49,667,372)]]
atlas=Image.new('RGBA',(1024,1024))
rng=random.Random(801174)
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--blade-vectors',type=Path,help='Export nominal petiole and tip UV for the physical size check')
args=parser.parse_args(); vectors=[[] for _ in range(4)]
for q in range(4):
    tile=Image.new('RGBA',(512,512));d=ImageDraw.Draw(tile)
    lean=rng.uniform(-40,40)
    def axis(t):return (256+lean*t+12*math.sin(t*5+q)-12*math.sin(q),505-409*t)
    d.line([axis(i/30) for i in range(31)],fill=(91,82,66,255),width=3)
    for j in range(22):
        t=.045+(j+rng.uniform(-.35,.35))*.041;side=(-1)**j
        bx,by=axis(t)
        length=(.30+.70*math.sin(math.pi*t)**.65)*rng.uniform(102,214)
        dx=length*side;dy=-length*rng.uniform(.16,.78)
        d.line([(bx,by),(bx+dx*.48,by+dy*.40+4),(bx+dx,by+dy)],fill=(82,78,59,255),width=2)
        for k in range(9):
            f=(k+.8+rng.uniform(-.32,.32))/10; x=bx+dx*f;y=by+dy*f+4*math.sin(math.pi*f)
            angle=math.atan2(dy,dx)+(-1)**k*rng.uniform(.35,.95)
            n=rng.choice(blades)
            length_px=rng.uniform(21,39);width_px=length_px*n.width/n.height*rng.uniform(.81,1.08)
            vectors[q].append([x/512,1-y/512,(x+math.cos(angle)*length_px)/512,1-(y+math.sin(angle)*length_px)/512])
            leaf=n.resize((max(3,round(width_px)),round(length_px)),Image.Resampling.LANCZOS)
            # Original tip points upward and petiole lies at the base.
            leaf=leaf.rotate(-math.degrees(angle)-90,Image.Resampling.BICUBIC,expand=True)
            cx=x+math.cos(angle)*length_px*.47;cy=y+math.sin(angle)*length_px*.47
            tile.alpha_composite(leaf,(int(cx-leaf.width/2),int(cy-leaf.height/2)))
    atlas.paste(tile,((q%2)*512,(q//2)*512))
# Dilate pigment behind transparent neighbors before hardware filtering.
data=np.array(atlas);mask=data[:,:,3]>24;rgb=data[:,:,:3].copy()
for _ in range(6):
    total=np.zeros_like(rgb,dtype=np.uint16); support=np.zeros(mask.shape,dtype=np.uint16)
    for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
        live=np.roll(mask,(dy,dx),(0,1))
        total+=np.roll(rgb,(dy,dx),(0,1))*live[:,:,None];support+=live
    fill=(~mask)&(support>0);rgb[fill]=total[fill]/support[fill,None];mask|=fill
data[:,:,:3]=rgb
out=root/'public/assets/vegetation/station-oak';out.mkdir(parents=True,exist_ok=True)
Image.fromarray(data).save(out/'sprigs.png',optimize=True)
if args.blade_vectors:
    args.blade_vectors.write_text(json.dumps(vectors),encoding='utf8')
print(out/'sprigs.png')
