"""Compare one measured calibration camera with clipped and surveyed transport."""
from pathlib import Path
import argparse,csv,json
import numpy as np
from PIL import Image,ImageDraw
from exr import layer_rgb,read_exr
from review import display

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('root',type=Path,nargs='?',default=Path('bench/results/transport/road-lab'))
base=parser.parse_args().root
scene=json.loads((base/'chart-input/noon/scene.json').read_text())
out=base/'chart-world';out.mkdir(exist_ok=True)
def pair(parent):
    frames=[read_exr(parent/'noon'/str(seed)/'reference.exr') for seed in (17,83)]
    rgb=[layer_rgb(x,'Combined') for x in frames]
    return (rgb[0]+rgb[1])*.5, (rgb[0]-rgb[1])*.5, frames
clipped,_,cf=pair(base/'chart-reference')
full,noise,ff=pair(out)
for seed,control,test in zip((17,83),cf,ff):
    for key in ('transport.Material Index.X','transport.Object Index.X'):
        if not np.array_equal(control[key],test[key]):
            raise ValueError('Primary identity changed for '+key)
    meta=json.loads((out/'noon'/str(seed)/'world-donors.json').read_text())
    print('Donor census',meta.keys())
height,width,_=full.shape
live=np.fromfile(base/'chart-resolved/noon/beauty-traa.f32','<f4').reshape(height,width,-1)[:,:,:3]
ids=ff[0]['transport.Material Index.X'].astype(int)
inside=(ids>0)&(ids==ff[1]['transport.Material Index.X'])
for axis in (0,1):
    for step in (-1,1):
        inside&=ids==np.roll(ids,step,axis=axis)
w=np.array([.2126,.7152,.0722])
rows=[]
for material in scene['materials']:
    label=material['name']
    if not (label.startswith('Calibration |') and ('sphere' in label or 'patch' in label)):continue
    mask=inside&(ids==material['id']+1)
    if not mask.any():continue
    a,b,c=[(m[mask]@w).mean() for m in (live,clipped,full)]
    rows.append(dict(target=label,pixels=int(mask.sum()),liveY=a,clippedY=b,surveyedY=c,liveBiasVsClipped=a/b-1,liveBiasVsSurveyed=a/c-1,
                     referenceNoise=np.sqrt(np.mean(noise[mask]**2)/np.mean(full[mask]**2))))
with (out/'chart-world.csv').open('w',newline='') as f:
    csvout=csv.DictWriter(f,fieldnames=rows[0]);csvout.writeheader();csvout.writerows(rows)
sheet=Image.new('RGB',(width*3,height+27),'#171b19')
for i,(title,pixels) in enumerate(zip(('WebGPU, 64 settled frames','Cycles, cutaway','Cycles, surveyed surroundings'),(live,clipped,full))):
    ImageDraw.Draw(sheet).text((i*width+4,7),title)
    sheet.paste(Image.fromarray((np.clip(display(pixels,.92),0,1)*255+.5).astype('uint8')),(i*width,27))
sheet.save(out/'chart-world.png')
for row in rows:
    if 'sphere' in row['target']:print(row)
