"""Compare registered production chase buffers and publish the fixed-pose night evidence."""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('previous',type=Path);parser.add_argument('current',type=Path);parser.add_argument('output',type=Path)
args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
folders=[args.previous,args.current]
receipts=[json.loads((d/'capture.json').read_text()) for d in folders]
assert receipts[0]['roi']==receipts[1]['roi'] and receipts[0]['samples']==receipts[1]['samples'], 'Camera, fleet, simulation or errors diverged'
roi=receipts[0]['roi'];h,w=roi['h'],roi['w']
record={'bundles':[r['bundle'] for r in receipts],'registration':receipts[0],'unchanged':{},'road':{}}
for sample in receipts[0]['samples']:
    name=sample['name'];record['unchanged'][name]={}
    for stage in ['scene','lit','velocity']:
        image=name+'-'+stage+'.f16'
        digests=[hashlib.sha256((folder/image).read_bytes()).hexdigest() for folder in folders]
        record['unchanged'][name][stage]=digests
    measurements=[]
    for folder in folders:
        def read(stage):
            return np.fromfile(folder/(name+'-'+stage+'.f16'),'<f2').reshape(h,w,4)[150:242,82:422,:3].astype('f4')
        delta=(read('resolved')-read('lit')) @ np.array([.2126,.7152,.0722],dtype='f4')
        rows=delta.mean(axis=1)
        measurements.append({'maxBrightRow':float(rows.max()),'rmsRow':float(np.sqrt(np.mean(rows**2))),
                             'rowVariation':float(rows.std()),'mean':float(rows.mean())})
    record['road'][name]=measurements
canvas=Image.new('RGB',(w*2,2*(h+30)+36),'white');pen=ImageDraw.Draw(canvas);font=ImageFont.load_default(size=18)
for col,title in enumerate(['Previous temporal resolve','Depth-validated history']):pen.text((col*w+9,7),title,font=font,fill='#102733')
for row,(key,title) in enumerate([('motion-moving','Moving night chase, 42.5 s'),('motion-settled','Same camera and vehicle held still')]):
    top=36+row*(h+30)
    for col,folder in enumerate(folders):
        with Image.open(folder/(key+'-display.png')) as still:canvas.paste(still.convert('RGB'),(col*w,top))
        pen.text((col*w+9,top+h+5),title,font=font,fill='#102733')
canvas.save(args.output/'chase-comparison.jpg',quality=96)
(args.output/'chase-receipt.json').write_text(json.dumps(record,indent=2)+'\n')
