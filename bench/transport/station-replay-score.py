"""Compare only matched camera/vehicle/world states and record costs from the native fixed-step replay."""
import argparse, csv, hashlib, json, math
from pathlib import Path
from collections import defaultdict
from statistics import mean
from PIL import Image, ImageDraw, ImageFont

def read(path):
    return json.loads(path.read_text(encoding='utf-8'))
def q(values, percentile):
    a=sorted(values)
    return a[max(0,math.ceil(percentile*len(a))-1)]
def stats(values):
    return {k:round(q(values,p),3) for k,p in [('p50',.5),('p95',.95),('p99',.99),('max',1)]}
def cpu_samples(folder):
    f=folder/'cpu.cpuprofile'
    if not f.exists():return []
    profile=read(f);nodes={v['id']:v for v in profile['nodes']};attribution=defaultdict(float)
    for node,t in zip(profile['samples'],profile['timeDeltas']):
        frame=nodes[node]['callFrame']; name=frame['functionName']
        if name in ('(idle)','(program)','(garbage collector)'):continue
        key=(name,frame['url'].rsplit('/',1)[-1],frame['lineNumber']+1)
        attribution[key]+=t/1000
    return [{'function':k[0],'script':k[1],'line':k[2],'sampledSelfMs':round(number,2)} for k,number in sorted(attribution.items(),key=lambda r:-r[1])[:20]]
def summarize(folder):
    c=read(folder/'capture.json');profile=read(folder/'profile.json');pace=read(folder/'pace.json')
    for run in (profile,pace):
        assert c['bundle']==run['bundle'] and c['recipeSHA256']==run['recipeSHA256'], 'build or replay recipe changed between runs'
        assert c['settings']==run['settings'], 'capture, profile and pace need identical settings'
    assert c['signatures']==profile['signatures'], 'profile trajectory drifted'
    assert len(c['signatures'])==120 and len(pace['states'])==360
    for start in (0,120,240):
        assert c['signatures']==pace['signatures'][start:start+120], 'paced trajectory drifted'
    if 'detailSignatures' in c:
        assert c['fleetFiles']==profile['fleetFiles']==pace['fleetFiles']
        assert c['detailSignatures']==profile['detailSignatures']
        for start in (0,120,240):
            assert c['detailSignatures']==pace['detailSignatures'][start:start+120], 'detail variants differ between traversals'
    samples=pace['states'];gpu=[f for batch in profile['timings'] for f in batch['frames']]
    assert len(gpu)==120
    stages=defaultdict(float)
    for batch in profile['timings']:
        for stage,v in batch['stages'].items():stages[stage]+=v['ms']/len(gpu)
    stageCPU=defaultdict(float)
    for state in profile['states']:
        for stage,v in state['stageCpu'].items():stageCPU[stage]+=v/len(gpu)
    traversal=[]
    for i in range(3):
        rows=[s for s in samples if s['run']==i and s['intervalMs'] is not None]
        traversal.append({'run':i,'warmup':rows[0].get('warmup','previous protocol'),'intervalMs':stats([s['intervalMs'] for s in rows]),'framesPerSecond':round(1000/mean(s['intervalMs'] for s in rows),2)})
    return c, {'traversals':traversal,'gpuSpanMs':stats([s['gpuSpanMs'] for s in gpu]),'gpuGapMs':stats([s['gpuSpanMs']-s['passMs'] for s in gpu]),'pooledFrameIntervalMs':stats([s['intervalMs'] for s in samples if s['intervalMs'] is not None]),'cpuUpdateMs':stats([s['cpuUpdateMs'] for s in samples]),'cpuSubmitMs':stats([s['cpuSubmitMs'] for s in samples]),'gpuPassSumMs':stats([s['passMs'] for s in gpu]),'gpuPassMeanMs':dict(sorted(stages.items(),key=lambda t:-t[1])),'cpuStageMeanMs':dict(sorted(stageCPU.items(),key=lambda t:-t[1])),'sampledCpu':cpu_samples(folder),'bundle':c['bundle']}
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ('before','after','output'):parser.add_argument(arg,type=Path)
    args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
    a,baseline=summarize(args.before);b,candidate=summarize(args.after)
    assert a['recipeSHA256']==b['recipeSHA256'] and a['signatures']==b['signatures'], 'input or observed transforms drifted'
    for k in ('sky','wind','wetness','sun','exposure','toneMapping','outputColorSpace','seed','width','height','vehicles','weather','backend','adapter'):
        assert a['settings'][k]==b['settings'][k], f'{k} changed'
    if 'detailSignatures' in a or 'detailSignatures' in b:
        assert a['detailSignatures']==b['detailSignatures'] and a['fleetFiles']==b['fleetFiles'], 'production assets or LOD changed between builds'
        detail={'files':b['fleetFiles'],'initial':b['states'][0]['detail'],'frames':[{'frame':i,'variants':[[p['variant'] for p in v['panels']] for v in state['detail']]} for i,state in enumerate(b['states'])]}
        (args.output/'fleet-detail.json').write_text(json.dumps(detail,indent=2)+'\n',encoding='utf8')
    audit={'recipeSHA256':a['recipeSHA256'],'matchedFrames':len(a['states']),'witnessVehicles':a['settings']['vehicles'],'settings':b['settings'],'before':baseline,'after':candidate}
    (args.output/'replay-summary.json').write_text(json.dumps(audit,indent=2)+'\n',encoding='utf8')
    with (args.output/'frame-times.csv').open('w',newline='') as f:
        writer=csv.writer(f);writer.writerow(['build','run','frame','time','intervalMs','cpuUpdateMs','cpuSubmitMs','warmup'])
        for name,d in [('before',args.before),('after',args.after)]:
            for row in read(d/'pace.json')['states']:writer.writerow([name,row['run'],row['frame'],row['t'],row['intervalMs'],row['cpuUpdateMs'],row['cpuSubmitMs'],row.get('warmup','previous protocol')])
    with (args.output/'gpu-times.csv').open('w',newline='') as f:
        writer=csv.writer(f);writer.writerow(['build','frame','passCount','passMs','gpuSpanMs'])
        for name,d in [('before',args.before),('after',args.after)]:
            frame=0
            for batch in read(d/'profile.json')['timings']:
                for row in batch['frames']:
                    writer.writerow([name,frame,row['passCount'],row['passMs'],row['gpuSpanMs']]);frame+=1
    for frame in [0,83]:
        w,h=960,540
        sheet=Image.new('RGB',(w*2,h+44),'#161f1b');draw=ImageDraw.Draw(sheet)
        try:font=ImageFont.truetype('segoeui.ttf',25)
        except OSError:font=ImageFont.load_default(size=25)
        for i,(label,d) in enumerate([('Before',args.before),('Current',args.after)]):
            with Image.open(d/f'frame-{frame}.png') as img:
                sheet.paste(img.convert('RGB').resize((w,h),Image.Resampling.LANCZOS),(i*w,44))
            draw.text((i*w+12,4),label,font=font,fill='white')
        sheet.save(args.output/f'wet-frame-{frame}.jpg',quality=93,subsampling=0)
if __name__=='__main__':main()
