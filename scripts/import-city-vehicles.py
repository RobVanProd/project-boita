"""Export authored Unreal vehicles to self-contained, grounded Three.js-ready GLBs.

python scripts/import-city-vehicles.py --editor PATH/UnrealEditor-Cmd.exe --project PATH/project.uproject --job job.json --work SCRATCH --output OUT

Each entry in job.vehicles has id, sourceAsset (/Game/...), optional lod, textureSize,
paintMaterials (exact source GLB names), and wheelNodes (FL/FR/RL/RR -> authored node).
An entry may point at a skeletal mesh or at a vehicle Blueprint to retain its attached
components and construction-time material overrides. Input packages remain untouched.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
import sys

import numpy as np
from scipy.spatial.transform import Rotation


def unpack(path):
    data = path.read_bytes()
    if struct.unpack_from('<4sII', data) != (b'glTF', 2, len(data)):
        raise ValueError(f'Invalid GLB: {path}')
    length, kind = struct.unpack_from('<I4s', data, 12)
    if kind != b'JSON':
        raise ValueError('Expected a JSON chunk')
    doc = json.loads(data[20:20 + length])
    offset = 20 + length
    size, kind = struct.unpack_from('<I4s', data, offset)
    if kind != b'BIN\0' or offset + 8 + size != len(data):
        raise ValueError('Expected one embedded binary chunk')
    if any('uri' in item for item in doc.get('images', []) + doc.get('buffers', [])):
        raise ValueError('External textures or buffers would escape the GLB')
    return doc, data[offset:]


def pack(doc, binary):
    s = json.dumps(doc, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    s += b' ' * (-len(s) % 4)
    return struct.pack('<4sIII4s', b'glTF', 2, 20 + len(s) + len(binary), len(s), b'JSON') + s + binary


def matrix(node):
    if 'matrix' in node:
        return np.array(node['matrix']).reshape(4, 4).T
    m = np.eye(4)
    m[:3, :3] = Rotation.from_quat(node.get('rotation', [0, 0, 0, 1])).as_matrix() @ np.diag(node.get('scale', [1, 1, 1]))
    m[:3, 3] = node.get('translation', [0, 0, 0])
    return m


def transform(points, m):
    return points @ m[:3, :3].T + m[:3, 3]


def world_matrices(nodes, roots):
    world = {}
    def visit(index, parent):
        if index in world:
            raise ValueError('Cycle or multiple parents in scene')
        world[index] = parent @ matrix(nodes[index])
        for child in nodes[index].get('children', []):
            visit(child, world[index])
    for index in roots:
        visit(index, np.eye(4))
    return world


def wheel_corner(name):
    text = re.sub(r'([a-z])([A-Z])', r'\1_\2', name).lower()
    tokens = re.findall('[a-z]+', text)
    if not any('wheel' in t or t in ('tire', 'tyre') for t in tokens):
        return None
    if any(t in ('brake', 'target', 'ik', 'suspension', 'helper', 'steer', 'spring') for t in tokens):
        return None
    for corner in ('fl', 'fr', 'rl', 'rr'):
        if corner in tokens:
            return corner.upper()
    fore = 'F' if any(t in ('front', 'f') for t in tokens) else 'R' if any(t in ('back', 'rear') for t in tokens) else ''
    side = 'L' if any(t in ('left', 'l') for t in tokens) else 'R' if any(t in ('right', 'r') for t in tokens) else ''
    return fore + side if fore and side else None


def normalize(raw, out, entry, texture_directory=None):
    doc, binary = unpack(raw)
    nodes = doc['nodes']
    scene = doc['scenes'][doc.get('scene', 0)]
    roots = scene['nodes'][:]
    world = world_matrices(nodes, roots)
    joints = {j for skin in doc.get('skins', []) for j in skin['joints']}
    named = entry.get('wheelNodes', {})
    by_corner = {}
    for i in world:
        name = nodes[i].get('name', '')
        corner = next((k for k,v in named.items() if v == name), None) if named else wheel_corner(name)
        if corner:
            by_corner.setdefault(corner, []).append(i)
    wheels = {}
    for corner in ('FL', 'FR', 'RL', 'RR'):
        candidates = by_corner.get(corner, [])
        if len(candidates) != 1:
            matches = [nodes[i].get('name') for i in candidates]
            raise ValueError(f"{entry['id']}: specify wheelNodes for {corner}; found {matches}; named wheel candidates: "
                             + ', '.join(n.get('name','') for n in nodes if re.search('wheel|tire', n.get('name',''), re.I)))
        wheels[corner] = candidates[0]

    binary_data = memoryview(binary)[8:]
    def accessor(i):
        a = doc['accessors'][i]
        view = doc['bufferViews'][a['bufferView']]
        dtype = {5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        n = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        item = np.dtype(dtype).itemsize
        return np.ndarray((a['count'],n),dtype,buffer=binary_data,offset=view.get('byteOffset',0)+a.get('byteOffset',0),
                          strides=(view.get('byteStride',n*item),item))

    # The City Sample static tyres are authored in chassis coordinates with
    # shared origins. Introduce an axle at each tyre's actual geometry centre.
    # Inverse local translation on its child preserves the authored rest pose.
    for corner, i in list(wheels.items()):
        old = nodes[i]
        if i in joints or 'mesh' not in old: continue
        prims = doc['meshes'][old['mesh']]['primitives']
        points = np.concatenate([accessor(p['attributes']['POSITION']) for p in prims])
        center = (points.min(axis=0) + points.max(axis=0)) * .5
        if np.linalg.norm(center) < .025: continue
        move = np.eye(4); move[:3,3] = center
        name = old['name']
        new_index = len(nodes)
        for parent in nodes:
            if i in parent.get('children', []):
                parent['children'] = [new_index if v == i else v for v in parent['children']]
        roots = [new_index if v == i else v for v in roots]
        nodes.append({'name':name,'matrix':(matrix(old)@move).T.reshape(-1).tolist(),'children':[i]})
        old['name'] = name+'_geometry'
        for key in ('matrix','translation','rotation','scale'): old.pop(key,None)
        old['translation'] = (-center).tolist()
        wheels[corner] = new_index
    world = world_matrices(nodes,roots)
    centers = {k: world[i][:3,3].copy() for k,i in wheels.items()}
    forward = (centers['FL'] + centers['FR'] - centers['RL'] - centers['RR']) * .5
    if math.hypot(forward[0], forward[2]) < .8:
        raise ValueError('Front and rear axle pivots did not resolve from the authored assembly')
    turn = Rotation.from_euler('y', -math.atan2(forward[0], forward[2]))
    rot = turn.as_matrix()
    lower, upper = np.full(3, np.inf), np.full(3, -np.inf)
    tire_points = {k: [] for k in wheels}
    triangles = 0
    descendants = {}
    def gather(i):
        return {i}.union(*(gather(c) for c in nodes[i].get('children', [])))
    for corner, i in wheels.items():
        descendants[corner] = gather(i)
    for i, m in world.items():
        node = nodes[i]
        if 'mesh' not in node:
            continue
        skin = doc['skins'][node['skin']]['joints'] if 'skin' in node else []
        for prim in doc['meshes'][node['mesh']]['primitives']:
            attrs = prim['attributes']
            pts = transform(accessor(attrs['POSITION']), m) @ rot.T
            lower = np.minimum(lower, pts.min(axis=0)); upper = np.maximum(upper, pts.max(axis=0))
            triangles += doc['accessors'][prim['indices']]['count']//3 if 'indices' in prim else len(pts)//3
            for corner, pivot in wheels.items():
                if i in descendants[corner]:
                    tire_points[corner].append(pts)
                elif pivot in skin and 'JOINTS_0' in attrs:
                    j = accessor(attrs['JOINTS_0']); w = accessor(attrs['WEIGHTS_0'])
                    if w.dtype.kind in ('u','i'):
                        w = w / np.iinfo(w.dtype).max
                    picked = ((j == skin.index(pivot)) & (w >= .45)).any(axis=1)
                    if picked.any(): tire_points[corner].append(pts[picked])
    contact = min(float(pts[:,1].min()) for clouds in tire_points.values() for pts in clouds)
    shift = -np.array([(lower[0]+upper[0])/2, contact, (lower[2]+upper[2])/2])
    wrapper = {'name':'BIOTA_grounded_vehicle','rotation':turn.as_quat().tolist(),'translation':shift.tolist(),'children':roots}
    scene['nodes'] = [len(nodes)]; nodes.append(wrapper)
    wheel_rows = []
    for corner, i in wheels.items():
        center = rot @ centers[corner] + shift
        local = np.linalg.inv(rot @ world[i][:3,:3])
        def axis(v):
            a = local @ v
            return (a / np.linalg.norm(a)).tolist()
        if not tire_points[corner]:
            raise ValueError(f'{corner}: wheel pivot carries no wheel geometry; use the complete authored vehicle assembly')
        surface = np.concatenate(tire_points[corner]) + shift
        # Robust contact distance removes an occasional shared suspension weight.
        radius = float(center[1] - np.percentile(surface[:,1], .3))
        if not .15 < radius < 1.3:
            raise ValueError(f'{corner}: wheel radius {radius:.3f} is inconsistent with a road vehicle')
        source_name = nodes[i]['name']
        name = 'BIOTA_Wheel_' + corner; nodes[i]['name'] = name
        wheel_rows.append({'name':name,'sourceNode':source_name,'kind':'bone' if i in joints else 'node',
                           'front':corner[0]=='F','side':'left' if corner[1]=='L' else 'right',
                           'center':center.tolist(),'radius':radius,'spinAxis':axis([1,0,0]),'steerAxis':axis([0,1,0])})
    materials = [material.get('name','') for material in doc.get('materials',[])]
    paint = entry.get('paintMaterials') or [name for name in materials if re.search('paint', name, re.I)]
    if not paint or not all(name in materials for name in paint):
        raise ValueError(f"Select the actual paint material from {materials}")
    if entry.get('liveryPaint'):
        from city_vehicle_livery import add_livery
        blob = bytearray(binary_data[:doc['buffers'][0]['byteLength']])
        matrices = world_matrices(nodes,scene['nodes'])
        add_livery(doc,blob,texture_directory,entry.get('atlasTileSize',384),entry['liveryPaint'],matrices)
        doc['buffers'][0]['byteLength'] = len(blob)
        blob.extend(b'\0'*(-len(blob)%4))
        binary = struct.pack('<I4s',len(blob),b'BIN\0') + blob
    data = pack(doc,binary)
    output = out / (entry['id']+'.glb')
    tmp = output.with_suffix('.glb.tmp'); tmp.write_bytes(data); tmp.replace(output)
    return {'id':entry['id'],'file':output.name,'sourceAsset':entry['sourceAsset'],'sourcePackage':entry['sourceAsset'].rsplit('/',1)[-1]+'.uasset',
            'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'dimensions':(upper-lower).tolist(),
            'wheelbase':float(np.linalg.norm(forward[[0,2]])), 'paintMaterials':paint,'wheels':wheel_rows,
            **({'fixedLivery':True} if entry.get('liveryPaint') else {}),
            'triangles':triangles,'materialCount':len(materials),'embeddedImages':len(doc.get('images',[]))}


def run():
    p = argparse.ArgumentParser(description=__doc__)
    for key in ['editor','project','job','work','output']:
        p.add_argument('--'+key,required=key not in ('editor','project'),type=Path)
    p.add_argument('--normalize-only',action='store_true')
    p.add_argument('--ddc-graph',help='Optional derived data graph configured by the source Unreal project')
    args = p.parse_args()
    work, out = args.work.resolve(), args.output.resolve()
    work.mkdir(parents=True,exist_ok=True); out.mkdir(parents=True,exist_ok=True)
    cfg = json.loads(args.job.read_text(encoding='utf-8-sig'))
    cfg['work'] = str(work)
    if not args.normalize_only:
        if not args.editor or not args.project: p.error('--editor and --project are required for Unreal export')
        cfg_path = work/'export-job.json'; cfg_path.write_text(json.dumps(cfg),encoding='utf-8')
        (work/'unreal-report.json').unlink(missing_ok=True)
        env = dict(os.environ, BIOTA_CITY_VEHICLE_JOB=str(cfg_path))
        script = Path(__file__).with_name('import-city-vehicles-unreal.py').resolve()
        render_args = ['-NullRHI','-NoShaderCompile'] if cfg.get('geometryOnly') else ['-AllowCommandletRendering','-RenderOffscreen']
        if args.ddc_graph: render_args.append('-ddc='+args.ddc_graph)
        subprocess.run([str(args.editor),str(args.project.resolve()),'-run=pythonscript','-script='+str(script),
                        '-Unattended','-NoSplash','-NoSound','-NoP4',*render_args,
                        '-abslog='+str(work/'unreal.log')],env=env,check=True)
        report = json.loads((work/'unreal-report.json').read_text())
        if 'error' in report: raise RuntimeError(report['error'])
    records = []
    for v in cfg['vehicles']:
        label = v['id']
        raw = work/(label+'.glb')
        if cfg.get('geometryOnly'):
            if not cfg.get('sourceAtlases'): raise ValueError('Production geometry-only exports require original source atlas maps')
            material_dir = work/'material'; material_dir.mkdir(exist_ok=True)
            material_glb = material_dir/(label+'.glb')
            helper = Path(__file__).with_name('import-city-vehicles-materials.py')
            subprocess.run([sys.executable,str(helper),'--geometry',str(raw),'--slots',str(work/(label+'-slots.json')),
                            '--properties',str(work/(label+'-materials.json')),'--textures',str(work/(label+'-textures')),
                            '--output',str(material_glb),'--size',str(v.get('atlasTileSize',384))],check=True)
            raw = material_glb
        records.append(normalize(raw,out,v,work/(v['id']+'-textures')))
    manifest = {'version':1,'coordinates':'metres, right-handed, +Y up, +Z forward; grounded tire contacts',
                'assetSource':cfg.get('assetSource'), 'vehicles':records}
    manifest_tmp = out/'manifest.tmp'; manifest_tmp.write_text(json.dumps(manifest,indent=2)+'\n', encoding='utf-8')
    manifest_tmp.replace(out/'manifest.json')
    print(json.dumps([{k:r[k] for k in ('id','file','bytes','triangles','dimensions','paintMaterials')} for r in records],indent=2))


if __name__ == '__main__':
    run()
