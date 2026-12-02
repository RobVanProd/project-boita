"""Extract the two verified near-view City pickup sections without duplicating textures."""
import argparse
import hashlib
import json
from pathlib import Path
import struct

SECTIONS = {
    'MI_vehTruck_vehicle04_1_m_veh_carpaint': 101060,
    'MI_vehTruck_vehicle04_2_m_veh_metal_chrome': 8616,
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('source_glb', type=Path)
parser.add_argument('destination', type=Path)
args = parser.parse_args()
source = args.source_glb.read_bytes()
if hashlib.sha256(source).hexdigest() != 'e94d21c744eb4ad222349be857ab680dc180fc31f4f24b81492c66690ee361e8':
    raise ValueError('Expected the verified high-detail City pickup export')
json_size = struct.unpack_from('<I', source, 12)[0]
doc = json.loads(source[20:20+json_size])
payload = memoryview(source)[28+json_size:]
out = dict(asset={'version':'2.0'}, scene=0, scenes=[{'nodes':[]}], nodes=[], meshes=[], bufferViews=[], accessors=[])
body = bytearray()
def copy_accessor(index):
    acc = doc['accessors'][index].copy()
    view = doc['bufferViews'][acc['bufferView']].copy()
    start = view.get('byteOffset', 0)
    body.extend(bytes(-len(body) % 4))
    view['byteOffset'] = len(body)
    body.extend(payload[start:start + view['byteLength']])
    acc['bufferView'] = len(out['bufferViews'])
    out['bufferViews'].append(view)
    out['accessors'].append(acc)
    return len(out['accessors']) - 1

found = []
for mesh in doc['meshes']:
    for primitive in mesh['primitives']:
        name = doc['materials'][primitive['material']]['name']
        if name not in SECTIONS:
            continue
        if doc['accessors'][primitive['indices']]['count'] != 3 * SECTIONS[name]:
            raise ValueError('Unexpected source tessellation for '+name)
        signature = {'indices': copy_accessor(primitive['indices']),
                     'attributes': {key:copy_accessor(i) for key,i in primitive['attributes'].items()}}
        idx = len(found)
        found.append(name)
        out['meshes'].append({'primitives':[signature]})
        out['nodes'].append({'name':name,'mesh':idx})
        out['scenes'][0]['nodes'].append(idx)
if sorted(found) != sorted(SECTIONS):
    raise ValueError('Incomplete close-range paint and chrome geometry')
body.extend(bytes(-len(body) % 4))
out['buffers']=[{'byteLength':len(body)}]
header=json.dumps(out,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
content=struct.pack('<4sII',b'glTF',2,28+len(header)+len(body))+struct.pack('<I4s',len(header),b'JSON')+header+struct.pack('<I4s',len(body),b'BIN\0')+body
args.destination.parent.mkdir(parents=True,exist_ok=True)
args.destination.write_bytes(content)
print(len(content),hashlib.sha256(content).hexdigest())
