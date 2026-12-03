"""Register the GPU photograph's light transition to the predicted opaque-boat shadow edge."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def measure_edge(image, points):
    luminance = np.asarray(image).astype(float) @ np.array([0.2126, 0.7152, 0.0722])
    offsets = np.arange(-32, 33)
    profile = np.array([luminance[points[:, 1], points[:, 0] + dx].mean() for dx in offsets])
    # Five-pixel boxes on either side reduce noise from the individual wave highlights.
    shifts = np.arange(-24, 25)
    drops = np.array([profile[dx + 27:dx + 32].mean() - profile[dx + 32:dx + 37].mean() for dx in shifts])
    return {
        'rows': len(points),
        'yRange': [int(points[:, 1].min()), int(points[:, 1].max())],
        'brightToDarkEdgeOffsetPixels': int(shifts[np.argmax(drops)]),
        'fivePixelBoxDropDisplayLuma': float(drops.max()),
        'outsideMinus12toMinus5MeanDisplayLuma': float(profile[20:28].mean()),
        'insidePlus5toPlus12MeanDisplayLuma': float(profile[37:45].mean()),
        'profileOffsets': offsets.tolist(),
        'profileDisplayLuma': profile.tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('matrix', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    geometry = json.loads((args.output / 'ray-check.json').read_text())
    panel = Image.new('RGB', (1060, 622), (19, 24, 28))
    draw = ImageDraw.Draw(panel)
    try:
        font = ImageFont.truetype('segoeui.ttf', 15)
    except OSError:
        font = ImageFont.load_default()
    for col, label in enumerate(['Released capture', 'Nearest opaque boat-shadow boundary']):
        draw.text((col * 530 + 8, 5), label, font=font)
    metrics = {}
    for row, (name, condition) in enumerate(geometry['conditions'].items()):
        path = args.matrix / f'V3-{name}.png'
        if hashlib.sha256(path.read_bytes()).hexdigest() != condition['photoSHA256']:
            raise ValueError(f'Capture changed since the ray check: {name}')
        image = Image.open(path).convert('RGB')
        points = np.asarray(condition['edge'])
        metrics[name] = measure_edge(image, points)
        overlay = image.copy()
        ImageDraw.Draw(overlay).line([tuple(map(int, p)) for p in points], fill=(86, 236, 235), width=3)
        for col, source in enumerate((image, overlay)):
            crop = source.crop((560, 630, 1400, 1055)).resize((530, 268), Image.Resampling.LANCZOS)
            panel.paste(crop, (col * 530, 38 + row * 292))
        draw.text((8, 304 + row * 292), name.capitalize(), font=font)
    panel.save(args.output / 'prediction.jpg', quality=94, subsampling=0)
    (args.output / 'image-registration.json').write_text(json.dumps(metrics, indent=2) + '\n')


if __name__ == '__main__':
    main()
