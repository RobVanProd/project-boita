"""Compare the released foam ribbons with invisible and hidden controls.

Usage: python bench/transport/score-wake-buffers.py BUFFER_FOLDER NEW_VIEW_FOLDER OUTPUT_FOLDER
All measurements use the registered pre-display linear readbacks. The panel
uses native-resolution screenshot crops of exactly the same image region.
"""
import hashlib
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

source, candidate, destination = map(Path, sys.argv[1:])
destination.mkdir(parents=True, exist_ok=True)
registration = json.loads((source / 'registration.json').read_text())
review = json.loads((candidate / 'holdouts.json').read_text())
roi = registration['roi']
width, height = roi['w'], roi['h']
pitch = ((width * 8 + 255) // 256) * 256 // 2

def load(file):
    raw = np.fromfile(file, '<f2')
    if raw.size not in (pitch * height, pitch * (height-1) + width*4):
        raise ValueError(f'Unexpected copy layout for {file}')
    padded = np.pad(raw, (0, pitch * height - raw.size))
    return padded.reshape(height, pitch)[:, :width*4].reshape(height, width, 4).astype(np.float32)

receipt = dict(registration, candidateBundle=review['bundle'], pixels=width*height,
               threshold='max absolute channel difference > 0.002', buffers={})
for name in ['scene', 'normal', 'velocity', 'transport', 'lit', 'resolved']:
    hidden = load(source / f'hidden-{name}.f16')
    values = {}
    for variant in ['zero', 'authored']:
        d = load(source / f'{variant}-{name}.f16') - hidden
        values[variant] = {'changedPixels': int(np.count_nonzero(np.max(np.abs(d), axis=2) > .002)),
                           'meanAbsoluteRGBA': np.abs(d).mean(axis=(0,1),dtype=np.float64).tolist(),
                           'maxAbsoluteRGBA': np.abs(d).max(axis=(0,1)).tolist()}
    receipt['buffers'][name] = values

images = [(source/'hidden.png', 'Wake geometry hidden'), (source/'zero.png', 'Same ribbons at zero opacity'),
          (source/'authored.png', 'Released foam ribbons'), (candidate/'V4-noon.png', 'Foam on the moving water surface')]
canvas = Image.new('RGB', (width*2, (height+34)*2), '#171717')
draw = ImageDraw.Draw(canvas)
receipt['screenshots'] = {}
for i,(file,label) in enumerate(images):
    left = i%2*width
    top = (i//2)*(height+34)
    x,y = roi['x'],roi['y']
    img=Image.open(file)
    if img.size != (1920,1080):
        raise ValueError(f'Invalid capture dimensions in {file}')
    canvas.paste(img.crop((x,y,x+width,y+height)), (left,top+34))
    draw.text((left+11,top+8),label,fill='white',font_size=15)
    receipt['screenshots'][label] = hashlib.sha256(file.read_bytes()).hexdigest()
canvas.save(destination/'wake-surface.jpg',quality=94,subsampling=0)
(destination/'wake-buffers.json').write_text(json.dumps(receipt,indent=2)+'\n')
