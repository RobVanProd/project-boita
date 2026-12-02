"""Rebuild the licensed verge tufts. Requires Blender, Pillow, NumPy and requests."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ASSET = 'grass_medium_02'


def derive_in_blender(source, output):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        obj.location = (0, 0, 0)
        reduce = obj.modifiers.new('Verge blade simplification', 'DECIMATE')
        reduce.ratio = .22
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=reduce.name)
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLTF_SEPARATE',
                              export_materials='NONE', export_animations=False, export_texcoords=True)


def rebuild():
    import numpy as np
    from PIL import Image
    import requests
    root = Path(__file__).resolve().parents[1]
    target = root / 'public/assets/vegetation' / ASSET
    cache = root / 'bench/results/grass-source-cache'
    cache.mkdir(parents=True, exist_ok=True)
    target.mkdir(parents=True, exist_ok=True)
    reg = requests.get('https://api.polyhaven.com/files/' + ASSET, timeout=30)
    reg.raise_for_status()
    reg = reg.json()
    gltf = reg['gltf']['1k']['gltf']
    sources = {}
    for entry in [gltf, *gltf['include'].values(), reg['Alpha']['1k']['png']]:
        name = entry['url'].rsplit('/', 1)[1]
        path = cache / name
        if not path.exists():
            response = requests.get(entry['url'], timeout=60)
            response.raise_for_status()
            path.write_bytes(response.content)
        data = path.read_bytes()
        if hashlib.md5(data).hexdigest() != entry['md5'] or len(data) != entry['size']:
            raise ValueError('Provider checksum mismatch for ' + name)
        sources[name] = {'url': entry['url'], 'md5': entry['md5'], 'sha256': hashlib.sha256(data).hexdigest()}
    original = json.loads((cache / (ASSET + '_1k.gltf')).read_bytes())
    geometry_only = json.loads(json.dumps(original))
    for key in ['materials', 'images', 'textures', 'samplers']:
        geometry_only.pop(key, None)
    for mesh in geometry_only['meshes']:
        mesh['primitives'][0].pop('material')
    source = cache / 'individual-tufts.gltf'
    source.write_text(json.dumps(geometry_only), encoding='utf8')
    derived = target / 'verge-tufts.gltf'
    subprocess.run([os.environ.get('BLENDER', 'blender'), '--background', '--factory-startup', '--disable-autoexec',
                    '--python-exit-code', '1', '--python', str(Path(__file__).resolve()),
                    '--', '--derive', str(source), str(derived)], check=True)
    model = json.loads(derived.read_bytes())
    for key in ['materials', 'images', 'textures', 'samplers']:
        if key in original:
            model[key] = original[key]
    model['materials'][0].update({'alphaMode': 'MASK', 'alphaCutoff': .32})
    triangles = {}
    for node in model['nodes']:
        if 'mesh' in node:
            prim = model['meshes'][node['mesh']]['primitives'][0]
            if 'TEXCOORD_0' not in prim['attributes']:
                raise ValueError('Tuft export lost blade UVs')
            prim['material'] = 0
            triangles[node['name']] = model['accessors'][prim['indices']]['count'] // 3
    for image in model['images']:
        name = Path(image['uri']).name
        if '_diff_' in name:
            rgb = Image.open(cache / name).convert('RGB')
            alpha = np.array(Image.open(cache / (ASSET + '_alpha_1k.png')), dtype=np.uint32)
            a8 = Image.fromarray(((alpha + 128) // 257).astype('uint8'))
            Image.merge('RGBA', (*rgb.split(), a8)).save(target / 'blade-rgba.png', compress_level=9)
            image['uri'] = 'blade-rgba.png'
            image['mimeType'] = 'image/png'
        else:
            shutil.copyfile(cache / name, target / name)
            image['uri'] = name
    model['asset']['copyright'] = 'Grass Medium 02 by Rico Cilliers, Poly Haven, CC0-1.0.'
    derived.write_bytes((json.dumps(model, separators=(',', ':')) + '\n').encode())
    files = [{'path': p.name, 'bytes': p.stat().st_size, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()}
             for p in sorted(target.iterdir()) if p.name != 'asset-manifest.json']
    manifest = {'id': 'polyhaven-grass-medium-02', 'author': 'Rico Cilliers',
                'source': 'https://polyhaven.com/a/' + ASSET, 'license': 'CC0-1.0', 'sources': sources,
                'trianglesByTuft': triangles, 'files': files}
    (target / 'asset-manifest.json').write_bytes((json.dumps(manifest, indent=2) + '\n').encode())
    print(triangles)


if '--derive' in sys.argv:
    derive_in_blender(*map(Path, sys.argv[-2:]))
elif __name__ == '__main__':
    rebuild()
