"""Make matched BIOTA verge contact sheets and summarize hardware timestamp samples."""
import argparse
import json
from pathlib import Path
from statistics import median

from PIL import Image, ImageDraw, ImageFont


def read(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))


def median_ms(record):
    blocks = [[s['passMs'] for s in block['frames']] for block in record['blocks']]
    assert len(blocks) == 3 and all(len(samples) >= 12 for samples in blocks)
    return {'samples': sum(map(len, blocks)),
            'medianPassSumMs': round(median([v for block in blocks for v in block]), 3),
            'blockMediansMs': [round(median(block), 3) for block in blocks]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before', 'after', 'output'):
        parser.add_argument(name, type=Path)
    parser.add_argument('--wet-overcast', type=Path)
    parser.add_argument('--surroundings',action='store_true')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    try:
        font = ImageFont.truetype('segoeui.ttf', 24)
    except OSError:
        font = ImageFont.load_default(size=24)
    report = {}
    for view in ('standing','elevated' if args.surroundings else 'close'):
        panel = Image.new('RGB', (1536, 2 * (432 + 40)), '#191d1e')
        draw = ImageDraw.Draw(panel)
        for row, sky in enumerate(('noon', 'overcast')):
            first, last = (read(folder / sky / 'capture.json') for folder in (args.before, args.after))
            a, b = first['records'][view], last['records'][view]
            assert first['dimensions'] == last['dimensions'] == [1280, 720]
            assert first['time'] == last['time'] == 42 and first['weather'] == last['weather'] == sky
            assert not first['errors'] and not last['errors']
            for key in ('pose', 'world', 'projection', 'adapter'):
                assert a[key] == b[key], (sky, view, key)
            if args.surroundings:
                assert a['ground']==b['ground'] and not a['margin'] and b['margin']
            else:
                assert not a['ground'] and b['ground']['rootedNodes'] > 0
            report[f'{sky}-{view}'] = {
                'before': median_ms(a), 'after': median_ms(b),
                'beforeSha256': first['sha256'], 'afterSha256': last['sha256'],
                'pose': a['pose'], 'adapter': a['adapter'], 'margin': b.get('margin',[]),
            }
            for col, (folder, label) in enumerate(((args.before,'Prior street'), (args.after,'Extended verge' if args.surroundings else 'Rooted verge'))):
                x, y = col * 768, row * 472
                photo = Image.open(folder / sky / (view + '.png')).convert('RGB')
                assert photo.size == (1280,720)
                panel.paste(photo.resize((768,432),Image.Resampling.LANCZOS), (x,y+40))
                draw.text((x+12,y+4), f'{label} · {sky.capitalize()}', font=font, fill='white')
        panel.save(args.output / f'rooted-verge-{view}.jpg', quality=92, subsampling=0, optimize=True)
    (args.output / 'rooted-verge-timings.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    if args.wet_overcast:
        wet = args.wet_overcast
        control = read(wet / 'matched-settings.json')
        assert control['settings']['wetness'] == .85 and control['settings']['weather'] == 'overcast'
        assert control['settings']['dimensions'] == [1920,1080]
        sheet = Image.new('RGB', (1536,944), '#191d1e')
        draw = ImageDraw.Draw(sheet)
        for row, (view, viewpoint) in enumerate((('whole','Ten-metre station'),('close','Pavement edge'))):
            for col, (version, label) in enumerate((('before','Prior street'),('after','Rooted verge'))):
                actual = read(wet / version / 'control.json')
                assert actual['settings'] == control['settings'] and actual['sha256'] == control[version+'Sha256']
                photo = Image.open(wet / version / (view+'.png')).convert('RGB')
                assert photo.size == (1920,1080)
                x, y = col*768, row*472
                draw.text((x+12,y+4),f'{label} · {viewpoint}',font=font,fill='white')
                sheet.paste(photo.resize((768,432),Image.Resampling.LANCZOS),(x,y+40))
        sheet.save(args.output / 'wet-overcast-verge.jpg',quality=90,optimize=True)
        sunny = Image.open(wet / 'after' / 'whole-noon.png').convert('RGB')
        assert sunny.size == (1920,1080)
        sunny.save(args.output / 'whole-station-noon-1080.jpg', quality=88, optimize=True)
        (args.output / 'wet-overcast-settings.json').write_text(json.dumps(control,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    main()
