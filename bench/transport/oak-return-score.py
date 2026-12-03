"""Read the actual WebGPU velocity XY in painted sensor pixels and score the returned shutter."""
import argparse,json,gzip,csv,io
from pathlib import Path
import numpy as np
from PIL import Image
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('run',type=Path);p.add_argument('mask',type=Path);p.add_argument('output',type=Path)
a=p.parse_args();m=np.asarray(Image.open(a.mask))>0;Y=np.array([.2126,.7152,.0722])
a.output.mkdir(parents=True,exist_ok=True)
def frame(mode,label,k):
 return np.fromfile(a.run/mode/f'{label}-{k}.f32','<f4').reshape(180,320,4)
def scalar(u):return np.linalg.norm(u[:,:,:2]*[160,-90],axis=-1)
def stats(x):
 return dict(zip(['mean','median','p90','p99','max'],map(float,[x.mean(),*np.quantile(x,[.5,.9,.99,1])])))
out={};columns={}
for k in ['bare','attached']:
 meta=json.loads((a.run/k/'receipt.json').read_text());out[k]={'source':meta['source'],'bundle':meta['bundle'],'controls':{}}
 assert len(meta['motionReceipt'])==5 and all(v['phaseFrames']==64 and v['jitterStart']==0 for v in meta['motionReceipt'])
 for label in ['start','repeat-start','returned-single','returned-settled']:
  resolved=frame(k,label,'resolved')[:,:,:3]@Y
  orig=frame(k,'start','resolved')[:,:,:3]@Y
  reference=np.mean(orig[m]);diff=resolved-orig
  vel=scalar(frame(k,label,'velocity'))
  phases={s:float(np.max(abs(frame(k,label,s)[:,:,:3]-frame(k,'start',s)[:,:,:3])[m])) for s in ['opaque','diffuse','albedo']}
  out[k]['controls'][label]={'meanLinearLuma':float(resolved[m].mean()),'resolvedNMAE':float(abs(diff[m]).mean()/reference),'resolvedAbsoluteDifference':stats(abs(diff[m])),'velocityPixelsPerFrame':stats(vel[m]),'instantaneousMaxRGBDifference':phases}
  columns[k+'-'+label+'-resolvedY']=resolved[m];columns[k+'-'+label+'-velocityPx']=vel[m]
for k in ['bare','attached']:
    repeat={}
    for term in ['opaque','diffuse','albedo','velocity','resolved']:
        left=frame(k,'repeat-start',term);right=frame(k,'returned-settled',term)
        repeat[term]={'differentRegisteredRGBAPixels':int(np.any(left[m]!=right[m],axis=1).sum()),'maxAbsoluteChannelDifferenceOnMask':float(abs(left[m]-right[m]).max()),'maxAbsoluteChannelDifferenceFullSensor':float(abs(left-right).max())}
    out[k]['settledVsRepeatedStatic']=repeat
out['n']=int(m.sum());out['motionConversion']='Raw scene velocity equals current minus previous NDC; X * 160, Y * minus 90 at 320 x 180.'
(a.output/'summary.json').write_text(json.dumps(out,indent=2)+'\n');buf=io.StringIO(newline='');w=csv.writer(buf);w.writerow(['x','y',*columns])
for i,(y,x) in enumerate(zip(*np.where(m))):w.writerow([x,y,*[format(v[i],'.9g') for v in columns.values()]])
(a.output/'history.csv.gz').write_bytes(gzip.compress(buf.getvalue().encode(),mtime=0))
