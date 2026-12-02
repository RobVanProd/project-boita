"""Summarize the 16 registered chase frames and the continuous night observation."""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont

p=argparse.ArgumentParser(description=__doc__);p.add_argument('previous',type=Path);p.add_argument('current',type=Path);p.add_argument('out',type=Path);args=p.parse_args()
folders=[args.previous,args.current];inputs=[json.loads((f/'motion.json').read_text()) for f in folders]
rows=[];canvas=Image.new('RGB',(1152,4*(248+28)+33),'white');pen=ImageDraw.Draw(canvas);font=ImageFont.load_default(size=18)
for i,label in enumerate(['Previous','Depth-validated history']):pen.text((i*576+8,6),label,fill='#172a39',font=font)
for j,w in enumerate(['night','wet','noon','dusk']):
    previous,current=[v['weather'][w]['samples'] for v in inputs]
    for a,b in zip(previous,current,strict=True):
        error=max(np.max(np.abs(np.array(a[k])-b[k])) for k in ['eye','projection'])
        if a['fleet']!=b['fleet'] or error>1e-8 or abs(a['time']-b['time'])>1e-8 or a['frame']!=b['frame']:raise ValueError('Mismatched route')
        rows.append({'weather':w,'frame':a['frame'],'second':a['time'],'maxMatrixDelta':float(error)})
    top=33+j*(248+28)
    for i,f in enumerate(folders):
        with Image.open(f/(w+'-45.png')) as im:canvas.paste(im.convert('RGB'),(i*576,top))
        pen.text((i*576+8,top+251),w+' at 43.5 s',font=font,fill='#172a39')
canvas.save(args.out/'weather-chase.jpg',quality=94)
timings=[]
for d in inputs:
    f=d['weather']['night']['timing']['frames'];timings.append({'bundle':d['bundle'],'gpuFrames':f,
        'activeMedianMs':float(np.median([s['passMs'] for s in f])),'elapsedMedianMs':float(np.median([s['gpuSpanMs'] for s in f])),
        'recordedSeconds':d['live']['time']-42,'recordingCallbacks':len(d['live']['times'])})
(args.out/'weather-motion.json').write_text(json.dumps({'samples':rows,'measurements':timings},indent=2)+'\n')
