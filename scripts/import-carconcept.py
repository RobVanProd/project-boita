"""Derive the unbranded CC BY CarConcept subset from a pinned upstream checkout.

Usage: python scripts/import-carconcept.py /path/to/glTF-Sample-Assets
This copies allowed files; it never edits or republishes a trademark image.
"""
from pathlib import Path
import hashlib
import json
import shutil
import subprocess
import sys

COMMIT = 'e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea'
source = Path(sys.argv[1]).resolve()
assert subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip() == COMMIT
original = source / 'Models/CarConcept/glTF-JPG'
target = Path(__file__).resolve().parents[1] / 'public/assets/vehicles/carconcept'
target.mkdir(parents=True, exist_ok=True)
model = json.loads((original / 'CarConcept.gltf').read_text())

for mesh in model['meshes']:
    for primitive in mesh['primitives']:
        if 'extensions' in primitive:
            primitive['extensions'].pop('KHR_materials_variants', None)
            if not primitive['extensions']:
                del primitive['extensions']
model.get('extensions', {}).pop('KHR_materials_variants', None)
if not model.get('extensions'):
    model.pop('extensions', None)
used_materials = sorted({p['material'] for m in model['meshes'] for p in m['primitives']})
material_map = {old: new for new, old in enumerate(used_materials)}
model['materials'] = [model['materials'][i] for i in used_materials]
for mesh in model['meshes']:
    for primitive in mesh['primitives']:
        primitive['material'] = material_map[primitive['material']]

# The sidewall normal map includes embossed marks, so both sidewall maps are excluded.
excluded_textures = {3, 11, 12}
excluded_files = ['Khronos_C.jpg', 'Tireside_C.png', 'Tireside_N.jpg']
removed_references = []


def remove_logo_refs(obj, path='materials'):
    if isinstance(obj, dict):
        for key in list(obj):
            value = obj[key]
            if key.endswith('Texture') and isinstance(value, dict) and value.get('index') in excluded_textures:
                removed_references.append(path + '/' + key)
                del obj[key]
                if key == 'emissiveTexture':
                    obj['emissiveFactor'] = [0, 0, 0]
            else:
                remove_logo_refs(value, path + '/' + key)
    elif isinstance(obj, list):
        for index, value in enumerate(obj):
            remove_logo_refs(value, path + '/' + str(index))


remove_logo_refs(model['materials'])
for material in model['materials']:
    if material.get('name') == 'Tireside':
        material['pbrMetallicRoughness'].update(baseColorFactor=[.022, .022, .022, 1], roughnessFactor=.74)
    if material.get('name') == 'License':
        material['pbrMetallicRoughness'].update(baseColorFactor=[.68, .67, .58, 1], roughnessFactor=.64)


def texture_refs(obj):
    if isinstance(obj, dict):
        for key, value in obj.items():
            if key.endswith('Texture') and isinstance(value, dict) and 'index' in value:
                yield value
            else:
                yield from texture_refs(value)
    elif isinstance(obj, list):
        for value in obj:
            yield from texture_refs(value)


references = list(texture_refs(model['materials']))
used_textures = sorted({ref['index'] for ref in references})
texture_map = {old: new for new, old in enumerate(used_textures)}
for ref in references:
    ref['index'] = texture_map[ref['index']]
model['textures'] = [model['textures'][i] for i in used_textures]
used_images = sorted({texture['source'] for texture in model['textures']})
image_map = {old: new for new, old in enumerate(used_images)}
for texture in model['textures']:
    texture['source'] = image_map[texture['source']]
model['images'] = [model['images'][i] for i in used_images]
model['extensionsUsed'] = [name for name in model['extensionsUsed'] if name not in ['KHR_materials_variants', 'KHR_materials_iridescence']]
model['asset']['copyright'] = 'Car Concept: original CC0 model by UnityFan; conversion and optimization by Eric Chadwick, ©2024 Darmstadt Graphics Group GmbH, CC BY 4.0. BIOTA modifications: removed trademark-bearing maps; selected Carmine materials. See ATTRIBUTION.md.'
model['asset']['extras'] = {'biotaSourceCommit': COMMIT, 'biotaModifications': 'Removed three trademark-bearing maps and all references; removed optional variants. Runtime true-metre scale, wheel rig, original sidewalls and plate.'}
(target / 'CarConcept.gltf').write_text(json.dumps(model, separators=(',', ':')) + '\n')
retained = [image['uri'] for image in model['images']] + [buffer['uri'] for buffer in model['buffers']]
assert not any(name in retained for name in excluded_files)
for name in retained:
    shutil.copy2(original / name, target / name)
shutil.copy2(source / 'LICENSES/CC-BY-4.0.txt', target / 'LICENSE-CC-BY-4.0.txt')
shutil.copy2(source / 'Models/CarConcept/LICENSE.md', target / 'LICENSE-UPSTREAM.md')
shutil.copy2(source / 'LICENSES/LicenseRef-LegalMark-Khronos.txt', target / 'LICENSE-LOGO-EXCLUSION.txt')

(target / 'ATTRIBUTION.md').write_text(f'''# Car Concept asset attribution

**Car Concept**, converted and optimized by **Eric Chadwick**, **©2024 Darmstadt Graphics Group GmbH**. The conversion and associated files are licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)**. The original concept-car model was released as CC0 by **UnityFan**.

- Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/{COMMIT}/Models/CarConcept
- Source README: https://github.com/KhronosGroup/glTF-Sample-Assets/blob/{COMMIT}/Models/CarConcept/README.md
- Original model: https://sketchfab.com/3d-models/free-concept-car-004-public-domain-cc0-4cba124633eb494eadc3bb0c4660ad7e
- License: https://creativecommons.org/licenses/by/4.0/ and LICENSE-CC-BY-4.0.txt in this directory. The full license contains the warranty disclaimer.

## Modifications for BIOTA

BIOTA selects the Carmine material set and removes optional material variants. The upstream license expressly excludes logos and associated trademarks. The Khronos_C.jpg, Tireside_C.png and Tireside_N.jpg trademark-bearing files are **not included**; all glTF texture references to them have been removed. Other visible marks using the logo atlas have their emissive map removed. No logo image is embedded in the geometry buffer. The plain sidewall and registration plate receive original, unbranded BIOTA graphics at runtime.

The runtime normalizes the vehicle to 4.8 metres long, centres the axles, rigs rolling wheels and steering, tunes glass and light response, and fits an original seated mannequin and camera. These are BIOTA modifications; neither the original authors nor the Khronos Group endorse BIOTA. Original geometry, allowed maps and their copyright remain under CC BY 4.0. Source files outside this derived subset remain available at the source link.
''')


def file_record(path, display=None):
    return {'path': display or path.name, 'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}


manifest = {
    'id': 'carconcept-ccby40',
    'source': f'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/{COMMIT}/Models/CarConcept',
    'commit': COMMIT,
    'license': 'CC-BY-4.0',
    'attribution': 'Eric Chadwick, ©2024 Darmstadt Graphics Group GmbH; original CC0 model by UnityFan',
    'excludedTrademarkFiles': excluded_files,
    'removedTextureReferences': removed_references,
    'upstreamEvidence': [file_record(source / name, name) for name in ['Models/CarConcept/README.md', 'Models/CarConcept/LICENSE.md', 'LICENSES/CC-BY-4.0.txt', 'LICENSES/LicenseRef-LegalMark-Khronos.txt', 'Models/CarConcept/glTF-JPG/CarConcept.gltf']],
    'files': [file_record(path) for path in sorted(target.iterdir()) if path.is_file() and path.name != 'asset-manifest.json'],
}
(target / 'asset-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(json.dumps({'directory': str(target), 'totalBytes': sum(f.stat().st_size for f in target.iterdir()), 'materials': len(model['materials']), 'textures': len(model['textures']), 'retained': retained}, indent=2))
