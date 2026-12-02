"""Compare same-pose moving and held chase buffers on the pavement below the rear bumper."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image,ImageDraw,ImageFont

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('capture',type=Path)
parser.add_argument('output',type=Path)
args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
meta=json.loads((args.capture/'capture.json').read_text())
size=(meta['roi']['h'],meta['roi']['w'])
results={'bundle':meta['bundle'],'details':meta['details'],'roi':meta['roi'],'groups':{}}

def rgb(name,stage):
    if stage=='display':return np.asarray(Image.open(args.capture/(name+'-display.png')).convert('RGB'),dtype=np.float32)/255
    return np.fromfile(args.capture/(name+'-'+stage+'.f16'),dtype='<f2').astype('f4').reshape(*size,4)[:,:,:3]

def luminance(x):return x @ np.array([.2126,.7152,.0722],dtype=np.float32)

stages=['scene','lit','resolved','display']
sheet=Image.new('RGB',(size[1]*2,30+len(stages)*(size[0]+25)),'white')
pen=ImageDraw.Draw(sheet);font=ImageFont.load_default(size=17)
pen.text((7,5),'Moving chase at 42.5 s',font=font,fill='black');pen.text((size[1]+7,5),'Held at the identical endpoint',font=font,fill='black')
for variant in ['motion','cut']:
    before=next(s for s in meta['samples'] if s['name']==variant+'-moving');after=next(s for s in meta['samples'] if s['name']==variant+'-settled')
    if abs(before['time']-after['time'])>1e-6 or not np.allclose(before['camera'],after['camera'],rtol=0,atol=1e-5):raise ValueError('Comparison camera moved')
    values={}
    for n,stage in enumerate(stages):
        moving=rgb(variant+'-moving',stage);settled=rgb(variant+'-settled',stage)
        if not np.isfinite(moving).all() or not np.isfinite(settled).all():raise ValueError('Non-finite '+stage)
        # The sampled road excludes the bumper and the strong lane lines near the image edges.
        patch=np.s_[150:242,82:422]
        difference=luminance(moving[patch])-luminance(settled[patch]);rows=difference.mean(axis=1)
        values[stage]={'roadMeanAbsoluteError':float(np.abs(difference).mean()),'roadRowBiasRms':float(np.sqrt(np.mean(rows**2))),
                       'roadRowBiasMax':float(np.max(np.abs(rows))),'movingMean':float(luminance(moving[patch]).mean()),'settledMean':float(luminance(settled[patch]).mean())}
        if variant=='motion':
            y=30+n*(25+size[0]);pen.text((7,y+3),stage+'  '+('display sRGB' if stage=='display' else 'linear, compressed equally for display'),font=font,fill='black')
            for col,image in enumerate([moving,settled]):
                positive=np.maximum(image,0)
                pixel=image if stage=='display' else (positive/(1+positive))**(1/2.2)
                sheet.paste(Image.fromarray(np.uint8(np.clip(pixel,0,1)*255)),(col*size[1],y+25))
    for frame in ['moving','settled']:
        key=variant+'-'+frame
        rows=luminance(rgb(key,'resolved')[patch]-rgb(key,'lit')[patch]).mean(axis=1)
        values[frame+'Resolve']={'rowBiasRms':float(np.sqrt(np.mean(rows**2))),'maxAbsoluteRowBias':float(np.max(np.abs(rows)))}
    results['groups'][variant]=values
sheet.save(args.output/'stage-comparison.jpg',quality=95)
(args.output/'stages.json').write_text(json.dumps(results,indent=2)+'\n')
