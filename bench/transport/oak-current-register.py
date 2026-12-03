import argparse,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
options=argparse.ArgumentParser(description='Compare two frozen tree exports at their registered cameras')
for arg in ('historical','frozen','masks','output'):options.add_argument(arg,type=Path)
options.add_argument('--field-sha256',required=True)
options.add_argument('--views',nargs='+',choices=['front','back','overcast'],default=['front','back'])
args=options.parse_args();old,new,masks=args.historical,args.frozen,args.masks
report={}
h=lambda x:hashlib.sha256(x.read_bytes()).hexdigest()
for l in args.views:
 a=json.loads((old/l/'scene.json').read_text());b=json.loads((new/l/'scene.json').read_text())
 f=lambda x:np.fromfile(new/l/(x+'.f32'),'<f4').reshape(180,320,4)
 visible=(f('authored-albedo')[:,:,:3]!=f('without-wood')[:,:,:3]).any(-1)
 mask=np.asarray(Image.open(masks/(l+'-bark.png')))>0
 report[l]={'matchesHistoricalLighting':a['lighting']==b['lighting'],'matchesHistoricalCamera':a['camera']==b['camera'],'camera':b['camera'],
 'nativeWoodVisibleFrozen':int((mask&visible).sum()),'nativeWoodVisibleLower':int((mask&visible&(np.arange(180)[:,None]>=90)).sum()),'totalFrozen':int(mask.sum()),'fieldSHA256':args.field_sha256,'maskSHA256':h(masks/(l+'-bark.png')),
 'files':{n:{'currentSHA256':h(new/l/n),'sameAsHistorical':h(old/l/n)==h(new/l/n)} for n in ['geometry.bin','texture-0.png','texture-1.png','texture-2.png','texture-3.png']}}
 assert report[l]['matchesHistoricalLighting'] and report[l]['matchesHistoricalCamera'] and all(x['sameAsHistorical'] for x in report[l]['files'].values())
 assert report[l]['nativeWoodVisibleFrozen']==report[l]['totalFrozen']
out=args.output;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,indent=2))
for l,r in report.items(): print(l,r['totalFrozen'],r['nativeWoodVisibleLower'])
