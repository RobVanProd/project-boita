"""Pack registered scan channels once, without normal-map conversion or gamma correction."""
from pathlib import Path
import hashlib
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ('asphalt_02', 'aerial_asphalt_01', 'brushed_concrete', 'grass_004', 'dry_mud_field_001', 'sandy_gravel_02', 'aerial_grass_rock', 'leafy_grass', 'coast_sand_rocks_02', 'coral_ground_02', 'dry_decay_leaves', 'sparse_grass', 'brown_mud_leaves_01', 'forest_leaves_02')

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
        if 'asphalt' in asset:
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
