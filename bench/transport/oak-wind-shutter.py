"""Compare repeated native measurements on the preregistered 43 s tile."""
import argparse,hashlib,json
from pathlib import Path

import numpy as np
from PIL import Image

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("run",type=Path)
a=p.parse_args();root=a.run
pr=json.loads((root/'preregistration.json').read_text())
mask=np.asarray(Image.open(root/'shutter-roi.png'))>0
assert hashlib.sha256((root/'shutter-roi.png').read_bytes()).hexdigest()==pr['priorShutter']['sha256']
assert mask.shape==(180,320) and mask.sum()==1024
def read(dir,name):
    return np.fromfile(dir/(name+'.f32'),'<f4').reshape(180,320,4)
A=root/'held-a/overcast';B=root/'held-b/overcast'
sources=[json.loads((d/'native.json').read_text()) for d in (A,B)]
assert sources[0]['phase']==sources[1]['phase'] and sources[0]['bundle']==sources[1]['bundle']
out={'phase':sources[0]['phase'],'module':sources[0]['bundle'],'pixels':int(mask.sum()),'views':{}}
for name in ('mid','atlas-complete'):
    rows={}
    for key in ('resolved','resolved-clear','velocity'):
        x=read(A,name+'-'+key)[mask];y=read(B,name+'-'+key)[mask]
        rows[key]={'maxAbsolute':float(abs(x-y).max()),'sameRGBA':int(np.all(x==y,axis=1).sum())}
        if key=='velocity':
            # Velocity is NDC per rendered step. Compare against a tenth of a pixel
            # at this sensor; silhouettes changing between renders are retained.
            px=np.linalg.norm(x[:,:2]*[160,90],axis=1)
            rows[key]['sensorMaxPx']=float(px.max());rows[key]['p99Px']=float(np.quantile(px,.99))
    out['views'][name]=rows
out['pass']=all(all(v['sameRGBA']==1024 for v in rows.values()) and rows['velocity']['sensorMaxPx']<.1 for rows in out['views'].values())
(root/'held-shutter.json').write_text(json.dumps(out,indent=2)+'\n')
if not out['pass']:raise ValueError('Held control changed; inspect before scoring the physical reference.')
