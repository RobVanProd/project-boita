"""Compare iris-locked WebGPU samples from ordinary, attached and invalid receiver pages."""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('run',type=Path);p.add_argument('mask',type=Path);p.add_argument('out',type=Path)
q=p.parse_args();root=q.run;m=np.asarray(Image.open(q.mask))>0;Y=np.array([.2126,.7152,.0722])
def receipt(k):return json.loads((root/k/'receipt.json').read_text())
def tile(k,name,phase):
 d=np.fromfile(root/k/f'{name}-{phase}.f32',dtype='<f4')
 assert d.size==320*180*4
 return d.reshape(180,320,4)[:,:,:3]
def error(a,b):
 e=(a-b)@Y
 den=max(float(abs((b@Y)[m]).mean()),1e-8)
 return {'selectedPixels':int(m.sum()),'meanAbsoluteY':float(abs(e[m]).mean()),'maxAbsoluteY':float(abs(e[m]).max()),'nmae':float(abs(e[m]).mean()/den)}
a,b=receipt('bare'),receipt('attached');assert a['bundle']==b['bundle'] and a['source']==b['source'] and a['weather']==b['weather']
assert len(a['events'])==len(b['events'])
for x,z in zip(a['events'],b['events']):
 for k in ['label','t','weather','wind','sun','camera']:assert x[k]==z[k],(k,x[k],z[k])
assert b['events'][0]['weight']==0 and b['events'][0]['screen']==1
out={'bundle':a['bundle'],'source':a['source'],'weather':a['weather'],'fallback':{},'fade':{},'postSwitchRestore':{},'motion':{}}
for phase in ['opaque','diffuse','albedo','resolved']:
 for case in ['original-state','sunset-fallback']:
  out['fallback'].setdefault(case,{})[phase]=error(tile('bare',case,phase),tile('attached',case,phase))
 lo,hi=[tile('attached',c,phase) for c in ['original-state','bank']]
 for w,k in [(.25,'quarter'),(.5,'half'),(.75,'three-quarter')]:
  out['fade'].setdefault(k,{})[phase]=error(tile('attached',k,phase),(1-w)*lo+w*hi)
 out['postSwitchRestore'][phase]=error(tile('attached','return-to-bank',phase),hi)
 for t in ['42-25','43','44']:
  k='moving-'+t;out['motion'].setdefault(k,{})[phase]=error(tile('attached',k,phase),tile('bare',k,phase))
if (root/'missing/receipt.json').is_file():
 c=receipt('missing');assert c['expectedFailure'] and a['bundle']==c['bundle']
 out['invalidBank']={'error':c['expectedFailure'],'stages':{s:error(tile('bare','original-state',s),tile('missing','original-state',s)) for s in ['opaque','diffuse','albedo','resolved']}}
q.out.write_text(json.dumps(out,indent=2)+'\n')
