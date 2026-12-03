"""Check backend agreement against the intact, registered CPU reference before attribution."""
import json
from pathlib import Path
import sys
import numpy as np

base,trial,out=map(Path,sys.argv[1:])
luma=np.array([.2126,.7152,.0722])
report=[]
for component in ['sky','bounce','bounce-with-sun']:
    tolerance,error_bias=(.03,.02) if component=='sky' else (.08,.05)
    for view in ['V5','V7']:
        estimates=[]
        for directory in [base,trial]:
            samples=[]
            for seed in [17,83]:
                j=json.loads((directory/f'street-{component}-1024-{seed}.json').read_bytes())
                if j['seed']!=seed or j['component']!=component or j['mode']!='street':raise ValueError('Wrong source')
                if directory==trial:
                    h=j['source'].get('selectedHIP',{})
                    if '7800 XT' not in h.get('name','') or j['source']['cyclesRequest']!='HIP':
                        raise ValueError('Select only the dedicated RX 7800 XT')
                samples.append(np.array([r['rgb'] for r in j['rows'] if r['id'].startswith(view+'/')])@luma)
            estimates.append(np.mean(samples,axis=0))
        left,right=estimates;delta=right-left
        bias=delta.sum()/left.sum()
        absolute=abs(delta).sum()/left.sum()
        report.append(dict(component=component,view=view,cpu=float(left.mean()),hip=float(right.mean()),bias=float(bias),
                           normalizedAbsolute=float(absolute),passGate=bool(absolute<=tolerance and abs(bias)<=error_bias)))
out.write_text(json.dumps(report,indent=2)+'\n')
print([(r['view'],r['component'],r['passGate'],round(r['normalizedAbsolute']*100,2)) for r in report])
if not all(r['passGate'] for r in report):raise SystemExit('Backend equivalence failed. Keep the controls distinct.')
