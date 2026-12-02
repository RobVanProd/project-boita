"""Pack registered scan channels once, without normal-map conversion or gamma correction."""
from pathlib import Path
import hashlib
import json
from PIL import Image
import numpy as np
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ('asphalt_02', 'aerial_asphalt_01', 'brushed_concrete', 'grass_004', 'dry_mud_field_001', 'sandy_gravel_02', 'aerial_grass_rock', 'leafy_grass', 'coast_sand_rocks_02', 'coral_ground_02', 'dry_decay_leaves', 'sparse_grass', 'brown_mud_leaves_01', 'forest_leaves_02')


def binder_grain(photo, source):
    """Linear aggregate reflectance below a yard pigment texel, normalized to unit area mean."""
    rgb = np.asarray(photo.convert('RGB'), dtype=float) / 255
    linear = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055)**2.4)
    gray = linear @ np.array([.2126, .7152, .0722])
    repeat_metres, sigma_metres = 3., .025
    coarse = gaussian_filter(gray, sigma_metres / repeat_metres * photo.width, mode='wrap')
    grain = gray / coarse
    grain /= grain.mean()
    scale = float(grain.max())
    # Keep at least half coverage when the browser uploads the three other data channels.
    alpha = np.rint(128 + 127 * grain / scale).astype('uint8')
    unscaled = (alpha.astype(float) - 128) / 127
    gain = 1 / unscaled.mean()
    restored = unscaled * gain
    old_alpha = 128 + np.asarray(photo.convert('L')).astype(int) // 2
    old_mean = (1 + .67 * np.clip(2 * old_alpha / 255 - 1.36, -.3, .5)).mean()
    return Image.fromarray(alpha), {
        'source': source.relative_to(ROOT).as_posix(),
        'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
        'repeatMetres': repeat_metres, 'lowPassSigmaMetres': sigma_metres,
        'alphaZero': 128, 'alphaSteps': 127, 'linearGain': gain, 'oldMean': old_mean,
        'sourceRmsGrain': grain.std(), 'restoredRmsGrain': restored.std(),
        'decodeRMSE': np.mean((restored-grain)**2)**.5, 'decodedMean': restored.mean()
    }

def pack():
    out = ROOT / 'public/assets/surface-response'
    out.mkdir(parents=True, exist_ok=True)
    records = []
    for asset in ASSETS:
        size = '2k' if asset == 'aerial_asphalt_01' else '1k'
        prefix = ROOT / 'public/assets/pbr' / asset
        def scan(channel):
            return Image.open(f'{prefix}_{channel}_{size}.jpg')
        nx, ny, nz = scan('nor_gl').convert('RGB').split()
        roughness = scan('rough').convert('L')
        # Photograph lightness is used only as a relative aggregate / stain mask.
        # Keep alpha above 0.5 to avoid zero-alpha data loss in image pipelines.
        if asset == 'asphalt_02':
            value, binder = binder_grain(scan('diff'), Path(f'{prefix}_diff_{size}.jpg'))
            (ROOT / 'assets/service-yard-binder.json').write_text(json.dumps(binder, indent=2) + '\n')
            channels = (nx, ny, roughness, value)
        elif 'asphalt' in asset:
            value = scan('diff').convert('L').point(lambda v: 128 + v // 2)
            channels = (nx, ny, roughness, value)
        elif asset in ('brown_mud_leaves_01','forest_leaves_02'):
            height = scan('disp').convert('L').point(lambda v: 128 + v // 2)
            channels = (nx, ny, roughness, height)
        elif asset == 'grass_004':
            # The average normal's length measures unresolved blade directions in each mip.
            channels = (nx, ny, roughness, nz)
        else:
            channels = (nx, ny, roughness)
        # The 30 m scan supplies broad history. The independent 3 m aggregate
        # supplies its close response; average registered channels before packing.
        if asset == 'aerial_asphalt_01':
            channels = tuple(c.resize((512, 512), Image.Resampling.BOX) for c in channels)
        response = Image.merge('RGBA' if len(channels) == 4 else 'RGB', channels)
        path = out / f'{asset}_{size}.png'
        response.save(path, compress_level=6)
        records.append(dict(asset=asset, width=response.width, sourceWidth=nx.width, path=path.relative_to(ROOT).as_posix(),
                            sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    (ROOT/'assets/surface-response.json').write_text(json.dumps(records, indent=2)+'\n', encoding='utf8')
if __name__ == '__main__':
    pack()
