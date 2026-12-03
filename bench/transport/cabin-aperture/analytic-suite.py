"""Run known source and receiver controls in a single private Blender process."""
import argparse
import json
from pathlib import Path
import runpy
import sys

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('output',type=Path)
p.add_argument('--device',required=True,choices=['CPU','HIP'])
a=p.parse_args(sys.argv[sys.argv.index('--')+1:])
a.output.mkdir(parents=True,exist_ok=True)
driver=Path(__file__).with_name('cycles-receivers.py')
modes=['analytic','window','tinted-window','floor','black-floor','disk','black-disk']
for mode in modes:
    component='bounce' if 'floor' in mode else 'sky'
    sys.argv=[sys.argv[0],'--',mode,str(a.output),'--threads','2','--samples','16384',
              '--seeds','17','83','--device',a.device,'--compact-bvh','--components',component]
    runpy.run_path(str(driver),run_name='__main__')
    print('Analytic case complete',mode,flush=True)
files=list(a.output.glob('*-16384-*.json'))
if len(files)!=len(modes)*2:raise ValueError('Incomplete fixed controls')
proof=[]
for file in sorted(files):
    j=json.loads(file.read_bytes())
    row=dict(mode=j['mode'],seed=j['seed'],source=j['source'],rows=j['rows'])
    err=max(abs(x-y) for spot in j['rows'] for x,y in zip(spot['rgb'],spot['expected']))
    proof.append(dict(**row,maxChannelError=err))
(a.output/'summary.json').write_text(json.dumps(proof,indent=2)+'\n')
