"""Score callback-to-callback windows from an ordinary BIOTA tour. Inputs are independent runs."""
import argparse
from bisect import bisect_left
import csv
import json
import hashlib
from math import ceil, isfinite
from pathlib import Path

TOLERANCE_MS = 0.2
ROUND_OFF_MS = 1e-8

def score(run):
    frames = run['diagnostics']['telemetry']['frames']
    if run['errors'] or run['adapter']['vendor'] != 'amd' or (run['width'],run['height']) != (1920,1080):
        raise ValueError('Expected a native 1080p AMD tour')
    d = run['diagnostics']
    if d['backend']!='webgpu' or d['quality']!='high' or (d['internalResolution']['width'],d['internalResolution']['height'])!=(1920,1080) or not d['ready']:
        raise ValueError('Unexpected production configuration')
    if not any(a['id'].startswith('city-sample-city-') and a.get('count',0)>0 for a in d['assets']):
        raise ValueError('Production fleet missing')
    if any(b['index'] != a['index']+1 for a,b in zip(frames,frames[1:])): raise ValueError('Dropped telemetry rows')
    intervals = [f['intervalMs'] for f in frames]
    t = [frames[0]['timestampMs']-intervals[0],*[f['timestampMs'] for f in frames]]
    if any(not isfinite(x) or x<=0 or abs(t[i+1]-t[i]-x)>.05 for i,x in enumerate(intervals)):
        raise ValueError('Callbacks and intervals disagree')
    if t[-1]-t[0] < 60000: raise ValueError('Tour shorter than 60 s')
    windows = []
    for start,time in enumerate(t):
        end = bisect_left(t, time + 10000, lo=start+1)
        if end==len(t): break
        elapsed=t[end]-time; count=end-start
        windows.append((time-t[0], t[end]-t[0], count, 1000*count/elapsed,elapsed/count))
    ordered=sorted(intervals)
    p95, p99 = [ordered[ceil(q*len(ordered))-1] for q in (.95,.99)]
    def passes(extra):
        return p95<=33.3+extra+ROUND_OFF_MS and p99<=50+extra+ROUND_OFF_MS and max(w[-1] for w in windows)<=1000/30+extra+ROUND_OFF_MS
    return windows, dict(frames=len(frames), elapsedMs=t[-1]-t[0], fps=1000*len(intervals)/(t[-1]-t[0]),
        p95Ms=p95,p99Ms=p99,maxMs=max(intervals),over50Ms=sum(x>50+ROUND_OFF_MS for x in intervals),
        over50PlusTolerance=sum(x>50+TOLERANCE_MS+ROUND_OFF_MS for x in intervals),over100Ms=sum(x>100+ROUND_OFF_MS for x in intervals),
        worstTenSeconds=min(windows,key=lambda w:w[3]), windows=len(windows),
        below30fps=sum(w[3]<30 for w in windows),beyondTimerTolerance=sum(w[-1]>1000/30+TOLERANCE_MS+ROUND_OFF_MS for w in windows),
        strictPass=passes(0),passWithDeclaredTimerTolerance=passes(TOLERANCE_MS))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('runs',type=Path,nargs='+')
    a=parser.parse_args(); a.output.mkdir(parents=True,exist_ok=True)
    if len({p.resolve() for p in a.runs})!=len(a.runs): raise ValueError('Duplicate tour input')
    results=[]; identity=None; seen=set()
    with (a.output/'ten-second-windows.csv').open('w',newline='') as file:
        writer=csv.writer(file);writer.writerow(['run','fromMs','untilMs','intervals','fps','meanIntervalMs'])
        for i,p in enumerate(a.runs,1):
            raw=p.read_bytes()
            digest=hashlib.sha256(raw).hexdigest()
            if digest in seen: raise ValueError('Identical tour recordings')
            seen.add(digest)
            run=json.loads(raw)
            key=(run['sha256'],run['weather'],run['quality'],run['adapter'])
            if identity is not None and identity!=key: raise ValueError('Runs must share a production configuration')
            identity=key
            windows,result=score(run)
            result['recordingSha256']=digest
            results.append(result)
            for w in windows:writer.writerow((i,*w))
    receipt={'bundle':identity[0],'timerToleranceMs':TOLERANCE_MS,'runs':results,
        'threeRunGate':('FAIL' if any(not r['passWithDeclaredTimerTolerance'] for r in results)
            else 'PASS' if len(results)>=3 else 'UNVERIFIED')}
    (a.output/'pacing.json').write_text(json.dumps(receipt,indent=2)+'\n')
    print(json.dumps(receipt))
