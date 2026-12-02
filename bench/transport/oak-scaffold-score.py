"""Assemble paired oak controls from the matching native cameras and both material states."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
for key in ('before', 'after', 'output'):
    parser.add_argument(key, type=Path)
parser.add_argument('--street-previous',type=Path)
parser.add_argument('--street-current',type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
try:
    label = ImageFont.truetype('segoeui.ttf', 22)
except OSError:
    label = ImageFont.load_default(size=22)

w, h, caption = 760, 428, 33
manifest = {}
for light in ('front', 'back', 'overcast'):
    runs = [json.loads((root / (light + '.json')).read_text(encoding='utf8'))
            for root in (args.before, args.after)]
    for name in ('adapter', 'weather', 'time', 'wind', 'sun', 'exposure', 'seed', 'leafTriangles'):
        assert runs[0][name] == runs[1][name], name
    assert runs[0]['reports'] == runs[1]['reports']
    assert max(abs(n) for n in runs[0]['reports'][0]['camera']) > 1
    assert runs[0]['barkMaps'] == [256, None, None] and runs[1]['barkMaps'] == [1024,1024,1024]
    manifest[light] = {k:r for k,r in zip(('previous','revised'),runs)}
    for material in ('authored','neutral'):
        sheet = Image.new('RGB', (2*w, 3*(h+caption)), '#14201b')
        draw = ImageDraw.Draw(sheet)
        for row, scale in enumerate(('close', 'mid', 'crown')):
            for col, (name, source) in enumerate(zip(('Previous', 'Current'), (args.before, args.after))):
                path = source / f'{light}-{scale}-{material}.jpg'
                with Image.open(path) as image:
                    assert image.size == (1920,1080) and max(v[1]-v[0] for v in image.getextrema()) > 50
                    x, y = col*w, row*(h+caption)
                    draw.text((x+9,y+1), f'{name}   {scale}   {material} bark', font=label, fill='white')
                    sheet.paste(image.resize((w,h), Image.Resampling.LANCZOS), (x,y+caption))
        sheet.save(args.output / f'{light}-{material}.jpg', quality=92, subsampling=0)
with (args.output/'capture.json').open('w',encoding='utf8') as f:
    json.dump(manifest, f, indent=2)
    f.write('\n')
hero = Image.new('RGB',(1600,2*(450+caption)),'#14201b')
draw = ImageDraw.Draw(hero)
for row, material in enumerate(('neutral','authored')):
    for col, (name, source) in enumerate(zip(('Previous','Current'),(args.before,args.after))):
        with Image.open(source / f'front-close-{material}.jpg') as im:
            x, y = col*800, row*(450+caption)
            draw.text((x+10,y+1), f'{name}   front light   {material} bark', font=label, fill='white')
            hero.paste(im.resize((800,450),Image.Resampling.LANCZOS),(x,y+caption))
hero.save(args.output/'fork-comparison.jpg',quality=93,subsampling=0)

if args.street_current and args.street_previous:
    street_manifest={}
    for light in ('noon','overcast'):
        src=args.street_current / light
        control=json.loads((src/'capture.json').read_text(encoding='utf8'))
        street_manifest[light]=control
        assert control['oldCardTriangles']==2680 and control['foldedTriangles']==10720
        assert control['scaffoldTriangles']==8912 and control['woodTriangles']==31112
        w,h=640,360
        sheet=Image.new('RGB',(3*w,2*(h+caption)),'#14201b')
        draw=ImageDraw.Draw(sheet)
        for row,view in enumerate(('elevated','standing')):
            former=args.street_previous / light / (view+'.png')
            for col,(name,file) in enumerate((('Previous street',former),('New scaffold, former leaf cards',src/(view+'-painted-control.jpg')),('Current street',src/(view+'-current.jpg')))):
                x,y=w*col,row*(h+caption);draw.text((x+9,y+1),name,font=label,fill='white')
                with Image.open(file) as im:
                    assert im.size==(1280,720)
                    sheet.paste(im.resize((w,h),Image.Resampling.LANCZOS),(x,y+caption))
        sheet.save(args.output/('street-'+light+'.jpg'),quality=93,subsampling=0)
    (args.output/'street-cameras.json').write_text(json.dumps(street_manifest,indent=2)+'\n',encoding='utf8')
