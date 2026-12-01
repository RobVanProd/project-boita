"""Rebuild the CC0 near-tree asset from its pinned, hash-checked primary sources.

Requires Blender 4.3.2, Python, NumPy and Pillow. These are offline authoring tools,
not runtime dependencies. Usage: python scripts/import-island-tree.py <cache-dir>
The 38.8 MB source blend remains in the cache and never enters the shipped assets.
"""
import hashlib
import json
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path
import numpy as np
from PIL import Image

project = Path(__file__).resolve().parents[1]
target = project / 'public/assets/vegetation/island_tree_02'
cache = Path(sys.argv[1]).resolve()
cache.mkdir(parents=True, exist_ok=True)
manifest = json.loads((target / 'asset-manifest.json').read_text())
for item in manifest['sourceFiles']:
    path = cache / item['path']
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == item['sha256']:
        continue
    request = urllib.request.Request(item['url'], headers={'User-Agent': 'Project-BIOTA-asset-import/1.0 (GitHub RobVanProd/project-boita)'})
    data = urllib.request.urlopen(request, timeout=90).read()
    if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
        raise RuntimeError(f'Source content changed: {item["path"]}')
    if 'md5' in item and hashlib.md5(data).hexdigest() != item['md5']:
        raise RuntimeError(f'Primary API MD5 mismatch: {item["path"]}')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)

subprocess.run([
    'blender', '--background', '--factory-startup', '--disable-autoexec',
    str(cache / 'island_tree_02_1k.blend'), '--python', str(project / 'scripts/export-island-tree.py'),
    '--', str(cache / 'derived'),
], check=True)
original = json.loads((cache / 'island_tree_02.gltf').read_text())
model = json.loads((cache / 'derived/island_tree_02_biota.gltf').read_text())
for key in ['materials', 'images', 'textures', 'samplers', 'extensionsUsed']:
    if key in original:
        model[key] = original[key]
expected_parts = [1977, 79202, 13821]
for index, primitive in enumerate(model['meshes'][0]['primitives']):
    if model['accessors'][primitive['indices']]['count'] // 3 != expected_parts[index]:
        raise RuntimeError('Derived primitive order or triangle counts changed.')
    primitive['material'] = index
for material in model['materials']:
    if material['name'] == 'island_tree_02_leaves':
        material['alphaMode'] = 'MASK'
        material['alphaCutoff'] = .45
model['asset']['copyright'] = 'Island Tree 02 by Rob Tuytel and Rico Cilliers, Poly Haven, CC0-1.0. BIOTA derived 95k triangle mesh from authored LOD1; see ATTRIBUTION.md.'
model['asset']['extras'] = {
    'polyhavenAsset': 'island_tree_02',
    'sourceBlendSha256': '424746755d270ad50c020c0fe08fe9f0927e655e1ae26d66964d3a3360dd0cd9',
    'sourceLOD': 'LOD1', 'derivedTriangles': 95000, 'alphaCutoff': .45,
    'alphaPacking': 'Original 16-bit leaf alpha rounded to 8-bit without gamma transfer, packed into A; source JPEG RGB unchanged.',
}
leaf_source = 'textures/island_tree_02_leaves_diff_1k.jpg'
leaf_target = 'textures/island_tree_02_leaves_rgba_1k.png'
for image in model['images']:
    if image['uri'] == leaf_source:
        image['uri'] = leaf_target
    else:
        shutil.copy2(cache / image['uri'], target / image['uri'])
# Pack scalar material data without changing source albedo pixels or applying gamma to coverage.
rgb = Image.open(cache / leaf_source).convert('RGB')
alpha16 = np.array(Image.open(cache / 'textures/island_tree_02_leaves_alpha_1k.png'), dtype=np.uint32)
alpha8 = ((alpha16 + 128) // 257).astype(np.uint8)
if rgb.size != alpha8.shape[::-1]:
    raise RuntimeError('Leaf colour and alpha dimensions do not match.')
Image.merge('RGBA', (*rgb.split(), Image.fromarray(alpha8))).save(target / leaf_target, compress_level=9)
model['buffers'][0]['uri'] = 'island_tree_02_lod2.bin'
shutil.copy2(cache / 'derived/island_tree_02_biota.bin', target / 'island_tree_02_lod2.bin')
(target / 'island_tree_02_lod2.gltf').write_text(json.dumps(model, separators=(',', ':')) + '\n')
shutil.copy2(cache / 'LICENSE-CC0-1.0.txt', target / 'LICENSE-CC0-1.0.txt')
shutil.copy2(cache / 'derived/geometry-audit.json', target / 'geometry-audit.json')
manifest['files'] = [
    {'path': path.relative_to(target).as_posix(), 'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    for path in sorted(target.rglob('*')) if path.is_file() and path.name != 'asset-manifest.json'
]
(target / 'asset-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
print('Rebuilt tree:', len(manifest['files']), 'files,', sum(item['bytes'] for item in manifest['files']), 'bytes.')
