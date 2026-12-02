"""Score direct solar and composite output on identical predeclared bark and resolved-tissue masks."""
import argparse
import csv
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from exr import read_exr,layer_rgb
from review import display

p=argparse.ArgumentParser(description=__doc__)
for k in ('captures','solar','full','leaf_full','masks','leaf_masks','output'):
    p.add_argument(k,type=Path)
a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
Y=np.array([.2126,.7152,.0722])
rows=[]
board=Image.new('RGB',(960,650),'#172320');draw=ImageDraw.Draw(board)
for i,h in enumerate(('Released solar shadow','Texel-scale near cascade','Cycles solar only')):
    draw.text((320*i+7,7),h,font=ImageFont.load_default(size=16))
for capture in ('back','front','overcast','leaf-1','leaf-2','leaf-3'):
    leaf=capture.startswith('leaf-');folder=a.captures/('back' if leaf else capture)
    key=capture if leaf else 'mid'
    def buf(t,channel):
        return np.fromfile(folder/(key+t+'-'+channel+'.f32'),'<f4').reshape(180,320,4)[...,:3]
    r=read_exr(a.solar/capture/'reference.exr')
    reference_direct=layer_rgb(r,'Combined')
    if leaf:
        reference_dir=a.leaf_full/capture
        samples=1024 if capture=='leaf-2' else 256
        regions={'tissue':np.asarray(Image.open(a.leaf_masks/(capture+'-mask.png')))>0}
    else:
        reference_dir=a.full/capture;samples=1024 if capture=='front' else 2048
        bark=np.asarray(Image.open(a.masks/(capture+'-bark.png')))>0
        regions={'wood':bark,'wood-upper':bark & (np.arange(180)[:,None]<90),'wood-lower':bark & (np.arange(180)[:,None]>=90),
                 'gray':np.asarray(Image.open(a.masks/(capture+'-gray.png')))>0}
    reference=np.mean([layer_rgb(read_exr(reference_dir/f'full-{samples}-{seed}/reference.exr'),'Combined') for seed in (17,83)],0)
    if not np.array_equal(buf('','albedo'),buf('-near','albedo')):raise ValueError('Shadow-only intervention changed geometry/material colors in '+capture)
    if leaf:
        row=int(capture[-1])-1
        draw.text((7,35+row*203),capture,font=ImageFont.load_default(size=15))
        for i,img in enumerate((buf('','direct'),buf('-near','direct'),reference_direct)):
            board.paste(Image.fromarray(np.uint8(np.clip(display(img,.92),0,1)*255+.5)),(i*320,56+row*203))
    for region,m in regions.items():
        denom=(reference@Y)[m].mean()
        for variant,t in [('released',''),('near','-near')]:
            direct=buf(t,'direct');combined=buf(t,'composite')
            lo=((direct-reference_direct)@Y)[m]/denom;total=((combined-reference)@Y)[m]/denom
            rows.append(dict(capture=capture,region=region,shadow=variant,pixels=int(m.sum()),referenceY=denom,
                solarOnlyRefY=float((reference_direct@Y)[m].mean()),nativeSolarY=float((direct@Y)[m].mean()),
                solarBiasOverFull=float(lo.mean()),solarNMAEOverFull=float(abs(lo).mean()),
                bias=float(total.mean()),nmae=float(abs(total).mean())))
with (a.output/'shadows.csv').open('w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
board.save(a.output/'solar-leaves.jpg',quality=92,subsampling=0)
