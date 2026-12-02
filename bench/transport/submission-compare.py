"""Compare successive native station runs with identical poses, fleet detail and presentation controls."""
import argparse, csv, json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean, median
import numpy as np
from PIL import Image

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('output',type=Path)
parser.add_argument('runs',nargs='+',type=Path)
parser.add_argument('--trace',nargs=2,type=Path,metavar=('CONTROL','CANDIDATE'))
args=parser.parse_args()
base=None
summary={}
raw_rows=[]
for path in args.runs:
    d=json.loads((path/'pace-headless.json').read_text(encoding='utf8'))
    if base is None:
        base=d
    raw_rows.extend([path.name,r['run'],r['frame'],r['interval'],round(r['update'],3),round(r['submit'],3)] for r in d['frames'])
    for k in ('witnesses','recipe'):
        assert d[k]==base[k],(path,k)
    for k in ('adapter','backend','detail','viewport','browser'):
        assert d['settings'][k]==base['settings'][k],(path,k)
    runs=[]
    for run in range(4):
        rows=[r for r in d['frames'] if r['run']==run]
        ms=[r['interval'] for r in rows if r['interval'] is not None]
        runs.append({'run':run,'fps':round(1000/mean(ms),2),'meanIntervalMs':round(mean(ms),3),
                     'p95IntervalMs':round(float(np.percentile(ms,95,method='inverted_cdf')),3),'maxIntervalMs':round(max(ms),3),
                     'medianSubmitMs':round(median(r['submit'] for r in rows),3)})
    summary[path.name]={'bundle':d['bundle'],'variant':d.get('variant','ordinary'),'startupPreparation':d.get('preparation'),'runs':runs}
photo_dirs=[p for p in args.runs if (p/'frame-0.png').exists()]
if len(photo_dirs)>=2:
    baseline=photo_dirs[0]
    for p in photo_dirs[1:]:
        images=[]
        for frame in (0,44,83,119):
            a=np.asarray(Image.open(baseline/f'frame-{frame}.png').convert('RGB'),dtype=np.int16)
            b=np.asarray(Image.open(p/f'frame-{frame}.png').convert('RGB'),dtype=np.int16)
            assert a.shape==b.shape==(1080,1920,3)
            diff=np.abs(a-b)
            images.append({'frame':frame,'MAEon255':round(float(diff.mean()),4),'pixelsOver2':int((diff.max(axis=2)>2).sum()),
                           'pixelsOver8':int((diff.max(axis=2)>8).sum()),'maxChannel':int(diff.max())})
        summary[p.name]['imageDifferencesFrom']=baseline.name
        summary[p.name]['convergedFrameDifferences']=images
args.output.parent.mkdir(parents=True,exist_ok=True)
with args.output.with_name('trial-frame-times.csv').open('w',encoding='utf8',newline='') as f:
    writer=csv.writer(f);writer.writerow(['build','run','frame','intervalMs','cpuUpdateMs','cpuSubmitMs']);writer.writerows(raw_rows)
if args.trace:
    with args.output.with_name('trial-native-calls.csv').open('w',encoding='utf8',newline='') as f:
        writer=csv.writer(f);writer.writerow(['build','pass','family','frames','draws','uniformWrites','uniformBytes','allBufferWrites','allBufferBytes'])
        for index,p in enumerate(args.trace):
            d=json.loads((p/'trace-headless.json').read_text(encoding='utf8'))
            assert d['witnesses']==base['witnesses'][:120] and d['recipe']==base['recipe']
            buckets=defaultdict(Counter)
            for frame in d['frames']:
                for group,values in frame['counts'].items():
                    buckets[group].update(values)
            for group,values in sorted(buckets.items()):
                writer.writerow([p.name,*group.split('/',1),len(d['frames'])]+[values[k] for k in ('draws','uniformWrites','uniformBytes','bufferWrites','bufferBytes')])
            if index==1:summary['pipelineOrigins']=d['audit']['pipelines']
args.output.write_text(json.dumps(summary,indent=2)+'\n',encoding='utf8')
