"""Summarize a warmed, registered oak orbit's separate native pacing and pass-timing runs."""
import argparse,json
from pathlib import Path
import numpy as np
p=argparse.ArgumentParser(description=__doc__);p.add_argument('root',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
def stats(x):
    y=np.asarray(x,dtype=float)
    return {'n':len(y),'median':float(np.median(y)),'p95':float(np.percentile(y,95)),'p99':float(np.percentile(y,99)),'max':float(y.max())}
data={}
meta=[]
for mode in ['cost-bare','cost-attached','gpu-bare','gpu-attached']:
    d=json.loads((a.root/mode/'receipt.json').read_text())
    meta.append((d['source'],d['bundle'],d['weather'],d['adapter']))
    timings=d['timings']
    assert len(timings)==3
    f=np.array([[x['raf'] for x in t['frames']] for t in timings])
    t=np.diff(f,axis=1)
    cost=np.array([[x['cpuSubmitMs'] for x in trial['frames']] for trial in timings]).flatten()
    row={'perTraverseMedianInterval':[float(np.median(i)) for i in t],'intervalMs':stats(t.flatten()),'cpuSubmitMs':stats(cost)}
    if mode.startswith('gpu-'):
        allframes=[f for trial in timings for f in trial['gpu']['frames']]
        row.update(gpuSpanMs=stats([f['gpuSpanMs'] for f in allframes]),activePassMs=stats([f['passMs'] for f in allframes]),passCount=stats([f['passCount'] for f in allframes]))
    data[mode]=row
assert all(m==meta[0] for m in meta)
a.output.write_text(json.dumps({'source':meta[0][0],'bundle':meta[0][1],'weather':meta[0][2],'adapter':meta[0][3],'stats':data},indent=2)+'\n')
