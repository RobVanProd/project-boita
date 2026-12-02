"""Summarize real WebGPU calls and Chrome timing evidence from one instrumented station run."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean, median
from math import ceil

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path)
parser.add_argument('output',type=Path)
args=parser.parse_args()
args.output.mkdir(exist_ok=True,parents=True)
def load(filename):
    return json.loads((args.source / filename).read_text(encoding='utf8'))
def write(filename,columns,rows):
    with (args.output/filename).open('w',encoding='utf8',newline='') as f:
        w=csv.writer(f);w.writerow(columns);w.writerows(rows)
def stat(values):
    v=sorted(values)
    return dict(mean=round(mean(v),3),p50=round(median(v),3),p95=round(v[ceil(len(v)*.95)-1],3),
                p99=round(v[ceil(len(v)*.99)-1],3),maximum=round(v[-1],3))
trace=load('trace-headless.json')
frames=trace['frames']
groups=defaultdict(Counter)
frame_rows=[]
for frame in frames:
    counters=Counter()
    for group,values in frame['counts'].items():
        counters.update(values);groups[group].update(values)
    i=frame['frame'];metrics=list(counters)
    gc=[v for v in trace['gc'] if v['frame']==f'station-frame-{i}' and v['name'] in ('MinorGC','MajorGC')]
    long=[v for v in trace['long'] if v['type']=='longtask' and v['start']<frame['end'] and v['start']+v['ms']>frame['start']]
    frame_rows.append([i,frame['interval'],round(frame['submit'],3),sum(v['us'] for v in gc)/1000,
                       len(long),max([v['ms'] for v in long],default=0)]+[counters[k] for k in metrics])
write('native-calls.csv',['pass','object family','frames']+metrics,
      [[*k.split('/',1),len(frames)]+[n[m] for m in metrics] for k,n in sorted(groups.items())])
write('first-traversal.csv',['frame','presentIntervalMs','cpuSubmitMs','gcMs','overlappingLongTasks','longestOverlappingTaskMs']+metrics,frame_rows)
write('material-draws.csv',['pass','family','material','drawsOver120Frames'],[[*key.split('/',2),v] for key,v in sorted(trace['audit']['byMaterial'].items(),key=lambda t:-t[1])])
pacing={}
cadence_rows=[]
presentation_rows=[]
for f in sorted(args.source.glob('pace-*.json')):
    d=json.loads(f.read_text(encoding='utf8'));assert d['recipe']==trace['recipe'] and d['bundle']==trace['bundle']
    cadence_rows.extend([d['presentation'],i,t] for i,t in enumerate(d['idle']['frames']))
    presentation_rows.extend([d['presentation'],x['run'],x['frame'],x['interval'],round(x['update'],3),round(x['submit'],3)] for x in d['frames'])
    runs=[]
    for i in range(max(r['run'] for r in d['frames'])+1):
        subset=[f for f in d['frames'] if f['run']==i]
        assert d['witnesses'][120*i:120*(i+1)]==trace['witnesses']
        runs.append({'run':i,'cameraEvents':len(subset),'intervalMs':stat([r['interval'] for r in subset if r['interval'] is not None]),
                     'cpuSubmitMs':stat([r['submit'] for r in subset])})
    pacing[d['presentation']]={'visibility':d['idle']['visibility'],'focused':d['idle']['focus'],'screen':d['idle']['screen'],
                               'emptyPageRafMs':stat(d['idle']['frames']),'runs':runs}
write('empty-page-cadence.csv',['browser','frame','intervalMs'],cadence_rows)
write('presentation-times.csv',['browser','run','frame','intervalMs','cpuUpdateMs','cpuSubmitMs'],presentation_rows)
report={'bundle':trace['bundle'],'recipe':trace['recipe'],'settings':trace['settings'],'pipelines':trace['audit']['pipelines'],
        'observerEvents':trace['long'],'pacing':pacing}
(args.output/'conditions.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
