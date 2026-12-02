"""Remove the repeatable cross-tile albedo bias from the CC0 beach scan."""
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parents[1]


def derive_sand(record):
    source = next(entry for entry in record['files'] if entry['channel'] == 'diff')
    original = ROOT / source['path']
    if hashlib.sha256(original.read_bytes()).hexdigest() != source['sha256']:
        raise ValueError('Source sand albedo differs from the pinned download.')
    rgb = np.asarray(Image.open(original).convert('RGB'), dtype=np.float64) / 255
    linear = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)

    # Average across a whole row to isolate the common brightness/cast.
    # Circular smoothing treats the first and last rows as neighbours at the tile seam.
    row_mean = linear.mean(axis=1)
    frequencies = np.fft.rfftfreq(len(row_mean))
    gaussian = np.exp(-.5 * (2 * np.pi * 16 * frequencies) ** 2)
    cast = np.fft.irfft(np.fft.rfft(row_mean, axis=0) * gaussian[:, None], n=len(row_mean), axis=0)
    balanced = linear / cast[:, None, :]
    balanced *= linear.mean(axis=(0, 1)) / balanced.mean(axis=(0, 1))
    srgb = np.where(balanced <= .0031308, balanced * 12.92, 1.055 * balanced ** (1 / 2.4) - .055)
    output = original.with_name('sandy_gravel_02_balanced_diff_1k.jpg')
    Image.fromarray(np.rint(srgb.clip(0, 1) * 255).astype(np.uint8)).save(output, quality=96, subsampling=0, optimize=True)
    data = output.read_bytes()
    record['derivatives'] = [{
        'path': output.relative_to(ROOT).as_posix(), 'sourcePath': source['path'],
        'generator': 'scripts/balance_sand.py', 'channel': 'diff', 'colorSpace': 'sRGB',
        'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data),
    }]


if __name__ == '__main__':
    manifest = ROOT / 'assets/materials.json'
    records = json.loads(manifest.read_text())
    derive_sand(next(record for record in records if record['id'] == 'sandy_gravel_02'))
    manifest.write_text(json.dumps(records, indent=2) + '\n', encoding='utf-8')
