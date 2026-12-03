"""Compare registered native street renders at the foreshore and offshore controls."""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
for name in ('base','survey','boat_control','geometry','output'):
    parser.add_argument(name, type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)

def read(path):
    return json.loads(path.read_text(encoding='utf8'))

def font(size):
    try:
        return ImageFont.truetype('segoeui.ttf',size)
    except OSError:
        return ImageFont.load_default(size=size)

signed = np.fromfile(args.geometry/'rays.raw',dtype='<f4').reshape(1080,1920,3)
distance, depth, world_z = signed.transpose(2,0,1)
gap = (distance < -.08) & (depth > 0)
y, x = np.indices(gap.shape)
x = x*750/1920
y = y*422/1080
strip = (x < 135) & (y > 214-x*.209) & (y < 225-x*.209)
patch = (x>140)&(x<207)&(y>179-(x-155)*.13)&(y<192-(x-155)*.13)
stats = read(args.geometry/'stats.json')
results = {'breakerReachMetres':570,'previousExcludedAreaM2':stats['area'],
           'previousMaxExcludedWidthM':stats['maxWidth'],'previousMaxExcludedDepthM':stats['maxDepth'],
           'potentialProjectedSamples':int(gap.sum()),'cases':{}}

for case in ('tideline-noon','tideline-wet','coast','V4-noon','V4-night'):
    ordinary = case.startswith('V4')
    before = args.boat_control if ordinary else args.base
    receipt0,receipt1=[read(d/'holdouts.json') for d in (before,args.survey)]
    tag='standard' if ordinary else 'poses'
    p0,p1=[r[tag][case] for r in (receipt0,receipt1)]
    da,db=[p['diagnostics'] for p in (p0,p1)]
    assert da['backend']==db['backend']=='webgpu' and da['adapter']==db['adapter']
    assert not da['errors'] and not db['errors'] and not da['assetErrors'] and not db['assetErrors']
    for key in ('seed','weather','quality','internalResolution'):
        assert da[key]==db[key],(case,key)
    if not ordinary:
        for key in ('camera','projection','sky','wind','wetness','exposure','sun','toneMapping','outputSpace'):
            assert p0[key]==p1[key],(case,key)
    else:
        assert da['preset']==db['preset'] and p0['settleFrames']==p1['settleFrames']
    previous, current = [Image.open(d/(case+'.png')).convert('RGB') for d in (before,args.survey)]
    a,b = [np.asarray(im,dtype=np.int16) for im in (previous,current)]
    diff = np.abs(a-b)
    measurements = {'previousBundle':receipt0['bundle'],'surveyBundle':receipt1['bundle'],
                    'adapter':db['adapter'],'weather':db['weather'],'meanRGBDifferenceOn255':round(float(diff.mean()),4),
                    'pixelsOver8':int((diff.max(axis=2)>8).sum())}
    if case.startswith('tideline'):
        scores=[]
        for image in (a,b):
            red,green,blue=image.transpose(2,0,1)
            criterion=(red-blue>38) if case.endswith('noon') else (red+green+blue<210)
            selected=strip & criterion
            scores.append({'stripPixels':int(selected.sum()),
                           'inGap':int((selected&gap).sum()),
                           'medianWaterMinusBedM':round(float(np.nanmedian(depth[selected])),4),
                           'exposedPatchPixels':int((patch&criterion).sum()),
                           'exposedPatchMedianWaterMinusBedM':round(float(np.nanmedian(depth[patch&criterion])),4)})
        measurements.update(previous=scores[0],survey=scores[1],camera=p0['camera'],projection=p0['projection'],
                            exposure=p0['exposure'],wind=p0['wind'])
        sheet=Image.new('RGB',(1600,725),'#18201e')
        draw=ImageDraw.Draw(sheet)
        for col,(im,title) in enumerate(((previous,'Previous shore'),(current,'Surveyed shore'))):
            x0=col*800
            draw.text((x0+12,7),title,font=font(25),fill='white')
            sheet.paste(im.resize((800,450),Image.Resampling.LANCZOS),(x0,44))
            draw.text((x0+12,502),'Same near waterline, detail',font=font(21),fill='white')
            sheet.paste(im.crop((0,416,660,570)).resize((800,187),Image.Resampling.LANCZOS),(x0,536))
        sheet.save(args.output/(case+'.jpg'),quality=93,subsampling=0)
    results['cases'][case]=measurements
(args.output/'measurements.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
