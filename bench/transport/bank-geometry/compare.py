from pathlib import Path
import json,hashlib,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFont
out=Path(sys.argv[1])
labels=['baseline','runner','tufts']
sw,sh=660,371
panel=Image.new('RGB',(sw*len(labels),3*(sh+35)),'#14191e')
draw=ImageDraw.Draw(panel)
font=ImageFont.truetype('segoeui.ttf',20)
records={}
for j,label in enumerate(labels):
 folder=out/(label+'-native')
 data=json.loads((folder/'holdouts.json').read_text())
 records[label]={'bundle':data['bundle'],'recipe':data['recipe'],'views':{}}
 for row,(view,crop) in enumerate([('bank',None),('bank',(525,630,1185,1001)),('workshop',None)]):
  photo=Image.open(folder/(view+'.png')).convert('RGB')
  assert photo.size==(1920,1080)
  p=data['poses'][view]
  assert p['diagnostics']['errors']==[] and p['diagnostics']['assetErrors']==[] and p['diagnostics']['backend']=='webgpu'
  if j:
   for k in ('camera','projection','eye','target','sky','exposure','toneMapping','outputSpace','sun','wind','wetness'):
    assert p[k]==baseline['poses'][view][k],(view,k)
  if crop:photo=photo.crop(crop)
  else:photo=photo.resize((sw,sh),Image.Resampling.LANCZOS)
  x,y=sw*j,(sh+35)*row
  draw.text((x+7,y+4),label+'   '+('standing Â· native crop' if crop else view),font=font,fill='white')
  panel.paste(photo,(x,y+35))
  if not crop:records[label]['views'][view]={k:p['diagnostics'][k] for k in ('drawCalls','triangles','internalResolution','adapter')}
  if j:
   a=np.asarray(Image.open(out/'baseline-native'/(view+'.png')).convert('RGB')).astype('float32')
   b=np.asarray(Image.open(folder/(view+'.png')).convert('RGB')).astype('float32')
   if view=='bank':a,b=a[630:1001,525:1185],b[630:1001,525:1185]
   else:a,b=a[340:600,1250:1750],b[340:600,1250:1750]
   delta=np.max(np.abs(a-b),axis=2)
   records[label]['views'][view]['pixelDelta']={'p50':float(np.median(delta)),'p90':float(np.percentile(delta,90)),'fractionOver8CodeValues':float((delta>8).mean()),'mean':float(delta.mean())}
 if j==0:baseline=data
panel.save(out/'native-comparison.jpg',quality=91,optimize=True)
(out/'native-comparison.json').write_text(json.dumps(records,indent=2)+'\n',encoding='utf8')
print(json.dumps(records)[:2300])
