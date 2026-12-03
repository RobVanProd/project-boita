"""Compare the original and scanned shoreline stone placements in registered native captures."""
import argparse, hashlib, json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

def read(root):
    return json.loads((root/'holdouts.json').read_text())

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['original','current','silhouettes','published']:
        p.add_argument(name,type=Path)
    args=p.parse_args()
    old,new=map(read,(args.original,args.current))
    data={'beforeBundle':old['bundle'],'afterBundle':new['bundle'],
          'silhouetteStudy':json.loads(args.silhouettes.read_text()),'views':{}}
    names=['path-scale-noon','tideline-noon','tideline-wet','coast']
    args.published.mkdir(parents=True,exist_ok=True)
    panel=Image.new('RGB',(1120,2*340+236),(24,28,26));draw=ImageDraw.Draw(panel)
    font=ImageFont.truetype('segoeui.ttf',18)
    detail=Image.new('RGB',(1280,830),(24,28,26))
    labels=ImageDraw.Draw(detail)
    for col,caption in enumerate(['Previous shoreline','Scanned stone and rebaked lighting']):
        draw.text((col*560+10,7),caption,font=font)
        labels.text((col*640+10,7),caption,font=font)
    for top,title in [(33,'Noon'),(310,'Wet overcast'),(587,'Bank from above')]:
        labels.text((10,top),title,font=font)
    for name in names:
        rows=[r['poses'][name] for r in (old,new)]
        for key in ['camera','projection','exposure','sun','sky','wind','wetness']:
            if rows[0][key]!=rows[1][key]:raise ValueError(name+' differs in '+key)
        images=[]
        for idx,(root,row) in enumerate(zip([args.original,args.current],rows)):
            filename=root/(name+'.png')
            if hashlib.sha256(filename.read_bytes()).hexdigest()!=row['sha256']:raise ValueError('Stale capture')
            im=Image.open(filename).convert('RGB')
            if im.size!=(1920,1080):raise ValueError('Native 1080p required')
            images.append(im)
            if name in ['tideline-noon','tideline-wet']:
                crop_y=58 if name=='tideline-noon' else 335
                detail.paste(im.crop((605,285,1245,535)),(idx*640,crop_y))
                top=32 if name=='tideline-noon' else 373
                panel.paste(im.resize((560,315),Image.Resampling.LANCZOS),(idx*560,top))
                draw.text((10,top+315),('Noon' if name=='tideline-noon' else 'Wet overcast'),font=font)
            if name=='path-scale-noon':
                detail.paste(im.crop((210,200,850,414)),(idx*640,612))
                # Same native patch of the bank, including four original footprints.
                panel.paste(im.crop((210,200,770,402)),(idx*560,715))
        region=[775,365,1140,540] if name.startswith('tideline') else None
        record={'original':rows[0]['sha256'],'current':rows[1]['sha256']}
        if region:
            patches=[np.asarray(im.crop(region),dtype=float) for im in images]
            record['standingCrop']=region;record['meanAbsoluteDisplayDifference']=float(np.abs(patches[1]-patches[0]).mean())
        data['views'][name]=record
    draw.text((10,690),'Bank from above, native crop',font=font)
    panel.save(args.published/'shoreline-stones.jpg',quality=94,subsampling=0)
    detail.save(args.published/'tideline-detail.jpg',quality=94,subsampling=0)
    (args.published/'measurements.json').write_text(json.dumps(data,indent=2)+'\n')
if __name__=='__main__':main()
