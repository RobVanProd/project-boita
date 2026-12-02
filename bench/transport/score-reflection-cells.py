"""Compare the four real PMREM readbacks and the paired, fixed station replay trials."""
import argparse
import json
import csv
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('root', type=Path)
parser.add_argument('out', type=Path)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
builds = ['old-128', 'old-256', 'stable-128', 'stable-256']
receipts = {key: json.loads((args.root/key/'probe.json').read_text()) for key in builds}
def pmrem(build, name):
    info = receipts[build][name]
    assert info['format'] == 'rgba16float'
    raw = np.fromfile(args.root/build/(name+'.raw'), dtype='u1')
    row_bytes = 8*info['width']
    pitch = ((row_bytes+255)//256)*256
    assert len(raw) >= (info['height']-1)*pitch+row_bytes
    return np.ndarray((info['height'],info['width'],4),dtype='<f2',buffer=raw,strides=(pitch,8,2))[:, :, :3].astype(np.float32)
def difference(a, b):
    return {'changedTexels': int(np.any(a != b, axis=2).sum()), 'meanAbsoluteLinearRGB': float(np.abs(a-b).mean()),
            'maxAbsoluteLinearRGB': float(np.abs(a-b).max())}
def font(size):
    try: return ImageFont.truetype('segoeui.ttf', size)
    except OSError: return ImageFont.load_default()
summary = {}
for kind in ('old', 'stable'):
    a, b = kind+'-128', kind+'-256'
    summary[kind] = {k: receipts[a][k]['sha256'] == receipts[b][k]['sha256'] for k in ('lit','silhouettes','radiance','coverage')}
    summary[kind]['radianceDifference'] = difference(pmrem(a,'radiance'),pmrem(b,'radiance'))
    summary[kind]['coverageDifference'] = difference(pmrem(a,'coverage'),pmrem(b,'coverage'))
assert all(summary['stable'][k] for k in ('lit','silhouettes')), summary
(args.out/'probes.json').write_text(json.dumps({'partitions':receipts,'agreementAcrossWidths':summary},indent=2)+'\n')
canvas = Image.new('RGB',(1044,638),(23,28,30))
draw=ImageDraw.Draw(canvas)
draw.text((15,8),'Roadside reflection probe | wet station',font=font(24),fill='white')
for row,kind in enumerate(('old','stable')):
    a,b = [pmrem(kind+'-'+str(w),'radiance') for w in (128,256)]
    for col,values in enumerate((a,b,np.abs(a-b))):
        display=np.clip(1.055*np.maximum(values,0)**(1/2.4)-.055,0,1)
        if col == 2:
            changed=np.any(values>0,axis=2)
            pixels=np.zeros((*changed.shape,3),dtype='uint8')
            pixels[changed]=[255,183,70]
        else:
            pixels=(display*255+.5).astype('uint8')
        image=Image.fromarray(pixels)
        x,y=14+col*345,46+row*296
        label=('Batch bounds' if kind=='old' else 'Individual placements')+' | '+['128 m','256 m','changed radiance texels'][col]
        draw.text((x,y),label,font=font(16),fill='white')
        canvas.paste(image,(x,y+29))
canvas.save(args.out/'reflection-probes.jpg',quality=93)

# Paired camera, vehicle detail, wind and simulation witnesses run independently of PMREM readback.
image_runs = ['stable-128-a','stable-256-a']
# Two reverse-order pairs from clean runs. The earlier pair supplies converged images only.
runs = ['stable-256-b','stable-128-b','stable-128-c','stable-256-c']
if all((args.root/run/'pace-headless.json').is_file() for run in runs):
    timings, rows, baseline = {}, [], None
    for run in runs:
        report = json.loads((args.root/run/'pace-headless.json').read_text())
        witness = (report['recipe'], report['witnesses'], report['settings']['detail'])
        assert baseline is None or baseline == witness, run
        baseline = witness
        by_route = []
        for repeat in range(4):
            frames = [f for f in report['frames'] if f['run']==repeat]
            intervals = [f['interval'] for f in frames if f['interval'] is not None]
            by_route.append({'traversal':repeat,'fps':1000/np.mean(intervals),'p95Ms':float(np.percentile(intervals,95)),
                             'maxMs':max(intervals),'medianSubmitMs':float(np.median([f['submit'] for f in frames]))})
            for f in frames: rows.append([run,repeat,f['frame'],f['interval'],f['update'],f['submit']])
        timings[run]={'routes':by_route,'bundle':report['bundle'],'adapter':report['settings']['adapter'],
                      'viewport':report['settings']['viewport'],'browser':report['settings']['browser'],
                      'emptyPageMedianIntervalMs':float(np.median(report['idle']['frames']))}
    with (args.out/'cell-timings.csv').open('w',newline='') as output:
        w=csv.writer(output);w.writerow(['trial','traversal','frame','intervalMs','cpuUpdateMs','cpuSubmitMs']);w.writerows(rows)
    deltas = []
    for frame in (0,44,83,119):
        a,b=[np.array(Image.open(args.root/run/f'frame-{frame}.png').convert('RGB'),dtype=np.int16) for run in image_runs]
        assert a.shape == b.shape == (1080,1920,3)
        delta = np.abs(a-b)
        deltas.append({'frame':frame,'meanAbsoluteChannelOn255':float(delta.mean()),'pixelsOver2':int((delta.max(axis=2)>2).sum()),
                       'pixelsOver8':int((delta.max(axis=2)>8).sum()),'maximum':int(delta.max())})
    (args.out/'cell-trials.json').write_text(json.dumps({'trials':timings,'convergedImages':deltas},indent=2)+'\n')
    frame = 83
    pair = Image.new('RGB',(1440,444),(23,28,30))
    pen=ImageDraw.Draw(pair)
    for i,run in enumerate(image_runs):
        tile=Image.open(args.root/run/f'frame-{frame}.png').convert('RGB').resize((720,405),Image.Resampling.LANCZOS)
        pair.paste(tile,(720*i,39))
        pen.text((720*i+12,9),f'{run.split("-")[1]} m tree cells | identical camera and traffic',font=font(18),fill='white')
    pair.save(args.out/'station-cell-width.jpg',quality=94)
