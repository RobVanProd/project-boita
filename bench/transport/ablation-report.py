"""Summarize isolated material and illumination changes under the four locked weathers."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

WEATHERS = ['noon','sunset','overcast','wet']

def measure(root, weather):
    report=json.loads((root/f'sweep-{weather}.json').read_text(encoding='utf-8'))
    if report['errors'] or report['width']!=640 or report['height']!=360:
        raise ValueError(f'Invalid hardware state in {root}')
    gpu=np.array([f['passMs'] for shot in report['shots'] for f in shot.get('frames',[])])
    if len(gpu)<100:
        raise ValueError(f'Insufficient native timestamp frames in {root}')
    color=np.asarray(Image.open(root/f'V2-{weather}.png').convert('RGB'),dtype=float)
    return color, gpu, report['hash']

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('root',type=Path)
    root=arg.parse_args().root
    data={}
    control=measure(root/'all','noon')[2]
    lines=['# Isolated component measurements','',f'Control bundle SHA-256 `{control}`. Each row changes one material family or lighting setting. The fixed High-profile camera is V2 at 640 × 360 and simulation time 42 s. Radiometric accuracy is scored separately with Cycles. The display difference is mean absolute RGB change on the 8-bit output. Each capture settles the production temporal filter independently, so small differences can reflect its sampling phase. GPU times sum native pass timestamps in milliseconds. Some component runs share the adapter with functional rendering checks. The sustained tour and fixed 720p measurements use the adapter exclusively.','','| Control | Weather | Mean RGB change | GPU median | GPU p95 | Frames |','|---|---|---:|---:|---:|---:|']
    for weather in WEATHERS:
        original,_,_=measure(root/'all',weather)
        for variant in sorted(p for p in root.iterdir() if p.is_dir()):
            color,gpu,digest=measure(variant,weather)
            diff=float(np.abs(color-original).mean())
            p50,p95=np.percentile(gpu,[50,95])
            data[f'{variant.name}/{weather}']={'displayMAE':diff,'gpuP50ms':p50,'gpuP95ms':p95,'frames':len(gpu),'bundle':digest}
            lines.append(f'| {variant.name} | {weather} | {diff:.3f} | {p50:.3f} | {p95:.3f} | {len(gpu)} |')
    (root/'summary.json').write_text(json.dumps(data,indent=2),encoding='utf-8')
    (root/'README.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')

if __name__=='__main__':
    main()
