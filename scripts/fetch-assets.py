"""Fetch the small pinned CC0 material set; committed files make this optional at runtime."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'public/assets/pbr'
ASSETS = {'aerial_grass_rock': 15.0, 'sandy_gravel_02': 2.5, 'asphalt_02': 3.0, 'leafy_grass': 2.0, 'sparse_grass': 2.0}
CHANNELS = {'Diffuse': 'diff', 'nor_gl': 'nor_gl', 'Rough': 'rough'}

def fetch(asset):
    request = urllib.request.Request(f'https://api.polyhaven.com/files/{asset}', headers={'User-Agent': 'BIOTA-research-scene/0.1'})
    with urllib.request.urlopen(request, timeout=45) as r:
        data = json.load(r)
    records = []
    for channel, suffix in CHANNELS.items():
        source = data[channel]['1k']['jpg']
        path = DEST / f'{asset}_{suffix}_1k.jpg'
        blob = urllib.request.urlopen(urllib.request.Request(source['url'], headers={'User-Agent': 'BIOTA-research-scene/0.1'}), timeout=60).read()
        if hashlib.md5(blob).hexdigest() != source['md5']:
            raise RuntimeError(f'Checksum mismatch: {asset}/{channel}')
        path.write_bytes(blob)
        records.append({'path': str(path.relative_to(ROOT)), 'url': source['url'], 'sha256': hashlib.sha256(blob).hexdigest(), 'bytes': len(blob), 'channel': suffix, 'colorSpace': 'sRGB' if suffix == 'diff' else 'linear'})
    return {'id': asset, 'source': f'https://polyhaven.com/a/{asset}', 'license': 'CC0-1.0', 'licenseSource': 'https://polyhaven.com/license', 'physicalWidthMetres': ASSETS[asset], 'resolution': 1024, 'files': records}

if __name__ == '__main__':
    DEST.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(fetch, ASSETS))
    (ROOT / 'assets/materials.json').write_text(json.dumps(records, indent=2) + '\n')
    print(json.dumps({'materials': len(records), 'files': sum(len(x['files']) for x in records), 'bytes': sum(f['bytes'] for x in records for f in x['files'])}))
