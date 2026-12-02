"""Publish the controlled launch comparison from foreground submission-study outputs."""
import argparse
import csv
import hashlib
import json
from math import ceil
from pathlib import Path
from statistics import median, mean

from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
runs = ['baseline', 'control', 'trial', 'prepared', 'startup-control', 'prepared-repeat', 'startup-control-repeat']
records = {run: json.loads((args.source / run / 'pace-foreground.json').read_text()) for run in runs}
baseline = records['baseline']
conditions = {'recipe': baseline['recipe'], 'settings': baseline['settings'], 'runs': {}}
with (args.output / 'intervals.csv').open('w', newline='') as stream:
    csvrows = csv.writer(stream)
    csvrows.writerow(['variant', 'traversal', 'frame', 'interval_ms', 'cpu_submit_ms', 'simulation_update_ms'])
    for name, data in records.items():
        if data['recipe'] != baseline['recipe'] or data['witnesses'] != baseline['witnesses']:
            raise ValueError(f'Camera or fleet diverged in {name}')
        if not data['settings']['focus'] or data['settings']['visibility'] != 'visible':
            raise ValueError(f'Window lost presentation focus in {name}')
        result = {'bundle': data['bundle'], 'baseRevision': data['settings']['commit'], 'startupDraw': data['settings'].get('firstDraw'),
                  'extraDraw': data['preparation'], 'emptyPageMedianMs': median(data['idle']['frames']),
                  'traversals': []}
        for run in range(4):
            frames = [f for f in data['frames'] if f['run'] == run]
            intervals = sorted(f['interval'] for f in frames if f['interval'] is not None)
            result['traversals'].append({'fps': round(1000/mean(intervals), 2),
                                         'p95Ms': round(intervals[ceil(0.95*len(intervals))-1], 2),
                                         'p99Ms': round(intervals[ceil(0.99*len(intervals))-1], 2),
                                         'maxMs': round(max(intervals), 2)})
            for f in frames:
                csvrows.writerow([name, run, f['frame'], '' if f['interval'] is None else round(f['interval'], 3),
                                  round(f['submit'], 3), round(f['update'], 3)])
        conditions['runs'][name] = result
conditions['cameraFleetDetailWitnessesSha256'] = hashlib.sha256(''.join(baseline['witnesses']).encode()).hexdigest()
(args.output / 'conditions.json').write_text(json.dumps(conditions, indent=2) + '\n')

img = Image.new('RGB', (1110, 450), 'white')
draw = ImageDraw.Draw(img)
font = ImageFont.load_default(size=17)
small = ImageFont.load_default(size=14)
draw.text((30, 18), 'When the coastal launch first enters the station replay', fill='#172a39', font=ImageFont.load_default(size=26))
draw.text((30, 58), 'Foreground WebGPU  /  1920 x 1080  /  wet street  /  first traversal', fill='#435665', font=font)
x = lambda frame: 75 + (frame-1)*970/118
y = lambda ms: 365 - ms*0.83
for value in [0, 50, 100, 150, 200, 250, 300]:
    draw.line((75, y(value), 1045, y(value)), fill='#d3dce1')
    draw.text((65,y(value)), str(value), anchor='rm', font=small, fill='#435665')
for frame in [1,20,40,60,80,100,119]:
    draw.text((x(frame),378), str(frame), anchor='mt', font=small, fill='#435665')
draw.text((30, 90), 'Frame interval (ms)', font=small, fill='#435665')
draw.text((1045,405), 'Replay frame', anchor='rt', font=small, fill='#435665')
for i, (name, label, color) in enumerate([('startup-control', 'Ordinary startup', '#ac4d2b'), ('prepared', 'Launch prepared', '#087a83')]):
    frames = [f for f in records[name]['frames'] if f['run']==0 and f['interval'] is not None]
    draw.line([(x(f['frame']),y(f['interval'])) for f in frames], fill=color, width=3)
    key = 75+i*235
    draw.line((key,416,key+30,416), fill=color, width=4)
    draw.text((key+40,416),label,anchor='lm',font=font,fill='#172a39')
img.save(args.output / 'first-traversal.png', optimize=True)
