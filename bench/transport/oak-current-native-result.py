"""Score the registered current street receiver and render its lower trunk comparison."""
import argparse
import csv
import gzip
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from exr import layer_rgb, read_exr


def compare_receiver(run, mask_file, output, include_split, native_directory, view, sky_test=False):
    native_directory = native_directory or run
    output.mkdir(parents=True, exist_ok=True)
    luminance = np.array([.2126, .7152, .0722])
    reference = np.mean([
        layer_rgb(read_exr(run / f'reference/{view}/wood-4096-{seed}/reference.exr'), 'Combined')
        for seed in (17, 83)
    ], axis=0) @ luminance
    mask = np.asarray(Image.open(mask_file)) > 0
    rows = np.arange(mask.shape[0])[:, None]
    regions = {'whole': mask, 'upper': mask & (rows < 90), 'lower': mask & (rows >= 90)}
    reference_report = json.loads((run / f'{view}-reference-4096.json').read_text())
    def read(tag, mode, stage):
        base = native_directory / f'native-{tag}' / view
        data = np.fromfile(base / f'{mode}-{stage}.f32', '<f4').reshape(180, 320, 4)
        return data[:, :, :3] @ luminance
    def receipt(tag):
        return json.loads((native_directory / f'native-{tag}/{view}/native.json').read_text())
    def score(image):
        scores = {}
        for name, selected in regions.items():
            mean = reference[selected].mean()
            assert abs(mean - reference_report['regions'][name]['meanReferenceY']) < 1e-8
            delta = (image-reference)[selected] / max(mean, .01*reference_report['grayMean'])
            bias, nmae = float(delta.mean()), float(abs(delta).mean())
            scores[name] = {'pixels': int(selected.sum()), 'bias': bias, 'nmae': nmae,
                            'passes': abs(bias) <= .1 and nmae <= .15}
        return scores
    baseline = receipt('baseline')
    report = {key:baseline[key] for key in ('source', 'bundle', 'field', 'hashes')}
    report['referenceSeeds'] = [17, 83]
    report['samplesPerSeed'] = 4096
    report['meanGrayY'] = reference_report['grayMean']
    report['geometryAndPhase'] = baseline['settings'][-1]
    base_label='sky256' if sky_test else 'uniform512'
    candidate_label='sky512' if sky_test else 'split'
    variants = {'field': ('baseline', 'mid'), base_label: ('baseline', 'atlas-complete')}
    if include_split:
        mixed = receipt('split')
        for key in ('source', 'bundle', 'field', 'hashes'):
            assert baseline[key] == mixed[key], key
        for a,b in zip(baseline['settings'],mixed['settings'],strict=True):
            for key in ('name','camera','projection','atmospherePhase','footprintPhases'):
                assert a[key] == b[key], key
        report['mixedStudyBundle'] = mixed['bundle']
        report['maskedRepeatedFieldMaxAbsY'] = {
            stage: float(abs(read('baseline','mid',stage) - read('split','mid',stage))[mask].max())
            for stage in ('albedo','opaque','composite','resolved-clear')
        }
        variants[candidate_label] = ('split', 'atlas-complete')
    report['stages'] = {}
    columns = {'reference': reference}
    for key,(tag,mode) in variants.items():
        report['stages'][key] = {}
        stages = ['opaque', 'composite', 'resolved-clear']
        if mode == 'atlas-complete': stages.insert(1, 'opaque-footprint-mean')
        for stage in stages:
            values = read(tag,mode,stage)
            report['stages'][key][stage] = score(values)
            columns[key + '/' + stage] = values
    # The masked high-spp camera cannot describe surrounding IDs. The full
    # registered 16-spp control supplies the true geometric boundary instead.
    from scipy.ndimage import distance_transform_edt
    full_ids = read_exr(run / f'reference/{view}/full-16-17/reference.exr')['transport.Object Index.X']
    visible = read('baseline','atlas-complete','albedo') != read('baseline','atlas-complete','without-wood')
    woody = (full_ids == 1) & visible
    assert np.all(woody[mask])
    distance = distance_transform_edt(np.pad(woody,6,mode='edge'))[6:-6,6:-6]
    lower = regions['lower']
    splits = {'within2px': distance <= 2, 'moreThan2to5px': (distance > 2) & (distance <= 5), 'beyond5px': distance > 5}
    report['lowerPixelGroups'] = {}
    for key in variants:
        if key == 'field': continue
        scores = {}
        for group,within in splits.items():
            selected = lower & within
            data = {}
            for stage in ['opaque','opaque-footprint-mean','resolved-clear']:
                loss = abs(columns[key+'/'+stage] - reference)[selected]
                data[stage] = float(100 * loss.sum() / (lower.sum() * reference[lower].mean()))
            scores[group] = {'pixels': int(selected.sum()), 'contributionToRegionNMAEPoints': data}
        report['lowerPixelGroups'][key] = scores
    csv_buffer = io.StringIO(newline='')
    writer = csv.writer(csv_buffer)
    writer.writerow(['x','y',*columns])
    for y,x in zip(*np.where(mask)):
        writer.writerow([x,y,*[format(values[y,x],'.9g') for values in columns.values()]])
    (output / f'native-{view}-bark.csv.gz').write_bytes(gzip.compress(csv_buffer.getvalue().encode(),mtime=0))
    (output / f'native-{view}.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    names = {'sky256':'Split receiver, 256 sky', 'sky512':'Split receiver, 512 sky', 'field': 'Current field', 'uniform512': 'Uniform 512 receiver', 'split': 'Split solar receiver'}
    panels = [(names[key], columns[key+'/resolved-clear']) for key in variants]
    panels.append(('Cycles, 2 x 4,096 spp', reference))
    # Center a 200-pixel crop on the selected lower wood, retaining every scored pixel.
    selected_half='upper' if sky_test else 'lower'
    y0=0 if sky_test else 90
    used_x = np.where(regions[selected_half])[1]
    width = max(200, int(used_x.max()-used_x.min()+1))
    left = max(0,min(mask.shape[1]-width, int((used_x.min()+used_x.max()-width+1)//2)))
    panel_width=2*width
    fig = Image.new('RGB',(panel_width*len(panels),215),(25,27,28))
    draw = ImageDraw.Draw(fig)
    try: font = ImageFont.truetype('segoeui.ttf',19)
    except OSError: font = ImageFont.load_default()
    for i,(label,image) in enumerate(panels):
        level = np.clip(image,0,1)
        display = np.rint(255*np.where(level<=.0031308,12.92*level,1.055*level**(1/2.4)-.055)).astype('u1')
        display[~mask] = 33
        picture = Image.fromarray(display[y0:y0+90,left:left+width]).resize((panel_width,180),Image.Resampling.NEAREST)
        draw.text((i*panel_width+8,4),label,font=font,fill='white')
        fig.paste(picture,(panel_width*i,32))
    fig.save(output / f'native-{view}.png')
    for key in variants:
        print(key,json.dumps(report['stages'][key]['resolved-clear']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('run', 'mask', 'output'): parser.add_argument(arg,type=Path)
    parser.add_argument('--split',action='store_true')
    parser.add_argument('--native-directory', type=Path)
    parser.add_argument('--view', choices=['front','back','overcast'], default='front')
    parser.add_argument('--sky-test', action='store_true')
    args = parser.parse_args()
    compare_receiver(args.run,args.mask,args.output,args.split,args.native_directory,args.view,args.sky_test)
