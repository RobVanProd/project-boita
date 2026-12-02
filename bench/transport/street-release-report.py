"""Verify and publish one production street matrix, foreground station and sustained tour."""
import argparse
import csv
import json
from math import ceil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('run', type=Path, help='Folder containing matrix, station and tour outputs')
parser.add_argument('previous_matrix', type=Path)
parser.add_argument('out', type=Path)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)

def read(path):
    return json.loads(path.read_text(encoding='utf8'))

def stats(intervals):
    s = sorted(intervals)
    duration = sum(s)
    return {'frames': len(s), 'elapsedMs': round(duration, 3), 'fps': round(1000*len(s)/duration, 2),
            'p95Ms': round(s[ceil(.95*len(s))-1], 2), 'p99Ms': round(s[ceil(.99*len(s))-1], 2), 'maxMs': round(s[-1], 2)}

matrix_dir = args.run/'matrix'
matrix = read(matrix_dir/'matrix.json')
station = read(args.run/'station/pace-foreground.json')
tour = read(args.run/'tour/sustained-runtime.json')
digest = matrix['bundle']['sha256']
if not digest == station['bundle'] == tour['sha256']:
    raise ValueError('The station, matrix and tour must use the same production bundle')
weather = ['noon','sunset','dusk','night','overcast','wet']
cameras = ['V'+str(i) for i in range(8)]
cases = {(r['preset'],r['weather']) for r in matrix['records']}
if matrix['status']!='CAPTURED' or cases != {(c,w) for c in cameras for w in weather} or len(matrix['records']) != 48:
    raise ValueError('Release matrix is incomplete')
if not station['settings']['focus'] or station['presentation']!='foreground' or station['settings']['visibility']!='visible':
    raise ValueError('Station timing requires a focused window')
assets = matrix['assetResponses']
if any('/assets/lighting/coastal-irradiance.bin.gz' not in assets[w] for w in weather):
    raise ValueError('Irradiance field missing from the release evidence')
served_assets=matrix['assetSha256']
if any(not set(assets[w]).issubset(served_assets) for w in weather):
    raise ValueError('Release checks lack a content fingerprint for a required runtime asset')

font = ImageFont.load_default(size=16)
sheet = Image.new('RGB', (8*240, 6*165+28), 'white')
pen = ImageDraw.Draw(sheet)
for i,c in enumerate(cameras):
    pen.text((i*240+120,7), c, fill='#192b38', anchor='mt', font=font)
with (args.out/'camera-weather.csv').open('w', newline='') as stream:
    table = csv.writer(stream)
    table.writerow(['camera','weather','backend','architecture','source_commit','bundle_sha256','city_vehicles','traffic_drivers','p03','p97'])
    for j,w in enumerate(weather):
        for i,c in enumerate(cameras):
            case = f'{c}-{w}'
            d = read(matrix_dir/(case+'.json'))['diagnostics']
            fleet = sum(a['count'] for a in d['assets'] if a['id'].startswith('city-sample-city-'))
            drivers = sum(a['count'] for a in d['assets'] if a['id']=='city-sample-traffic-drivers')
            if (d['commit']!=station['settings']['commit'] or d['sourceDirty'] is not False or fleet!=10 or drivers!=6 or
                    d['backend']!='webgpu' or d['adapter'].get('isFallbackAdapter') or d['adapter']!=station['settings']['adapter']):
                raise ValueError(f'Unexpected release, asset or adapter in {case}')
            with Image.open(matrix_dir/(case+'.png')) as image:
                if image.size != (1920,1080): raise ValueError(f'Unexpected image dimensions for {case}')
                tile = image.convert('RGB').resize((240,135),Image.Resampling.LANCZOS)
                counts = tile.convert('L').histogram()
                pixels = sum(counts)
                p03,p97 = [next(k for k in range(256) if sum(counts[:k+1])>=q*pixels) for q in [.03,.97]]
                if p97-p03<8: raise ValueError(f'Flat capture in {case}')
                sheet.paste(tile,(i*240,28+j*165))
            pen.text((i*240+8,165+j*165),w,fill='#293d48',font=font)
            table.writerow([c,w,d['backend'],d['adapter']['architecture'],d['commit'],digest,fleet,drivers,p03,p97])
sheet.save(args.out/'camera-weather-grid.jpg',quality=89)

comparison = Image.new('RGB',(1600,2*475+38),'white')
draw = ImageDraw.Draw(comparison)
for x,label in [(12,'Previous street'),(812,'Current street')]: draw.text((x,8),label,font=ImageFont.load_default(size=21),fill='#172938')
for j,case in enumerate(['V2-wet','V7-noon']):
    for i,folder in enumerate([args.previous_matrix,matrix_dir]):
        with Image.open(folder/(case+'.png')) as image:
            comparison.paste(image.convert('RGB').resize((800,450),Image.Resampling.LANCZOS),(800*i,38+475*j))
        draw.text((800*i+8,489+475*j),case.replace('-','  /  '),fill='#293d48',font=font)
comparison.save(args.out/'street-comparison.jpg',quality=93)

with (args.out/'frame-times.csv').open('w', newline='') as stream:
    table=csv.writer(stream)
    table.writerow(['test','traversal','frame','route_ms','interval_ms','cpu_submit_ms','cpu_update_ms'])
    station_stats=[]
    for run in range(4):
        frames=[r for r in station['frames'] if r['run']==run]
        station_stats.append(stats([r['interval'] for r in frames if r['interval'] is not None]))
        for f in frames:
            table.writerow(['station',run,f['frame'],round(f['raf']-frames[0]['raf'],3),'' if f['interval'] is None else round(f['interval'],3),round(f['submit'],3),round(f['update'],3)])
    rows=tour['diagnostics']['telemetry']['frames']
    start=rows[0]['timestampMs']
    heavy=[]
    for f in rows:
        t=f['timestampMs']-start
        interval=f['intervalMs']
        if 35000<=t<55000: heavy.append(interval)
        table.writerow(['tour',0,f['index'],round(t,3),round(interval,3),round(f['cpuSubmitMs'],3),round(f['cpuUpdateMs'],3)])
receipt={'source':station['settings']['commit'],'bundle':matrix['bundle'],'adapter':station['settings']['adapter'],
         'assetsByWeather':assets,'servedAssetSha256':served_assets,'focus':station['settings']['focus'],'firstDraw':station['settings']['firstDraw'],
         'stationFirst':station_stats[0],'stationWarm':station_stats[1:],'tour':stats([r['intervalMs'] for r in rows]),
         'tour35To55s':stats(heavy),'completed':matrix['completed']}
if (args.run/'promotion.json').exists():
    promotion=read(args.run/'promotion.json')
    if promotion['runtimeSha256']!=digest or any(promotion['assets'].get(url)!=value for url,value in served_assets.items()):
        raise ValueError('Promoted runtime differs from the capture')
    receipt['promotion']=promotion
(args.out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
