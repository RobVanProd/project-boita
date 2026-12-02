"""Fetch the small pinned CC0 material set; committed files make this optional at runtime."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/assets/pbr'
ASSETS = {'aerial_grass_rock': 15.0, 'sandy_gravel_02': 2.5, 'asphalt_02': 3.0, 'leafy_grass': 2.0, 'sparse_grass': 2.0, 'brushed_concrete': 2.5, 'aerial_asphalt_01': 30.0, 'dry_mud_field_001': 3.0, 'wood_planks_grey': 1.5, 'gravel_floor_02': 2.0, 'dry_decay_leaves': 2.0, 'jolcham_oak_bark_01': 1.0, 'coast_sand_rocks_02': 15.0, 'coral_ground_02': 2.0, 'brown_mud_leaves_01': 1.30, 'forest_leaves_02': 3.001}
CHANNELS = {'Diffuse': 'diff', 'nor_gl': 'nor_gl', 'Rough': 'rough'}

def fetch(asset):
    request = urllib.request.Request(f'https://api.polyhaven.com/files/{asset}', headers={'User-Agent': 'BIOTA-research-scene/0.1'})
    with urllib.request.urlopen(request, timeout=45) as r:
        data = json.load(r)
    records = []
    resolution = '2k' if asset == 'aerial_asphalt_01' else '1k'
    channels = dict(CHANNELS)
    if asset in ('brown_mud_leaves_01', 'forest_leaves_02'):
        channels['Displacement'] = 'disp'
    for channel, suffix in channels.items():
        source = data[channel][resolution]['jpg']
        path = DEST / f'{asset}_{suffix}_{resolution}.jpg'
        blob = urllib.request.urlopen(urllib.request.Request(source['url'], headers={'User-Agent': 'BIOTA-research-scene/0.1'}), timeout=60).read()
        if hashlib.md5(blob).hexdigest() != source['md5']:
            raise RuntimeError(f'Checksum mismatch: {asset}/{channel}')
        path.write_bytes(blob)
        records.append({'path': path.relative_to(ROOT).as_posix(), 'url': source['url'], 'sha256': hashlib.sha256(blob).hexdigest(), 'bytes': len(blob), 'channel': suffix, 'colorSpace': 'sRGB' if suffix == 'diff' else 'linear'})
    return {'id': asset, 'source': f'https://polyhaven.com/a/{asset}', 'license': 'CC0-1.0', 'licenseSource': 'https://polyhaven.com/license', 'physicalWidthMetres': ASSETS[asset], 'resolution': 2048 if resolution == '2k' else 1024, 'files': records}

if __name__ == '__main__':
    DEST.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(fetch, ASSETS))
    from fetch_grass import fetch_grass
    records.append(fetch_grass(DEST))
    from balance_sand import derive_sand
    derive_sand(next(record for record in records if record['id'] == 'sandy_gravel_02'))
    (ROOT / 'assets/materials.json').write_text(json.dumps(records, indent=2) + '\n')
    from pack_ground_response import pack
    pack()
    from bake_service_yard import bake
    bake()
    print(json.dumps({'materials': len(records), 'files': sum(len(x['files']) for x in records), 'bytes': sum(f['bytes'] for x in records for f in x['files'])}))
