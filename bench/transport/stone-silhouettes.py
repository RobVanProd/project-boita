"""Measure shoreline stone silhouettes against the original scans in five fixed directions."""
import argparse
import base64
import json
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

def source_mesh(folder, key):
    g = json.loads((folder / (key + '.gltf')).read_text())
    raw = (folder / (key + '.bin')).read_bytes()
    primitive = g['meshes'][0]['primitives'][0]
    def data(index):
        a = g['accessors'][index]
        view = g['bufferViews'][a['bufferView']]
        typ = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
        width = {'VEC3':3,'SCALAR':1}[a['type']]
        return np.frombuffer(raw, dtype=typ, count=a['count']*width,
                             offset=view.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,width)
    xyz = data(primitive['attributes']['POSITION']).astype(np.float64)
    low, high = xyz.min(axis=0), xyz.max(axis=0)
    xyz = (2*xyz-low-high)/(high-low)
    return xyz[:,[2,1,0]] * [1,1,-1], data(primitive['indices']).reshape(-1,3)

def silhouette(xyz, triangles, azimuth, elevation):
    yaw, tilt = np.radians([azimuth,elevation])
    across = [np.cos(yaw),0,-np.sin(yaw)]
    vertical = [-np.sin(tilt)*np.sin(yaw),np.cos(tilt),-np.sin(tilt)*np.cos(yaw)]
    points = np.column_stack([xyz @ across, xyz @ vertical])
    image = Image.new('1',(768,768)); draw = ImageDraw.Draw(image)
    pixels = np.rint(384+points*[248,-248]).astype(int)
    for triangle in pixels[triangles]:
        draw.polygon([tuple(p) for p in triangle], fill=1)
    return np.asarray(image)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('release',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    original=json.loads(subprocess.check_output(['node','--input-type=module','--eval',
        "import {IcosahedronGeometry} from 'three';console.log(JSON.stringify(Array.from(new IcosahedronGeometry(1,2).attributes.position.array)))"],
        cwd=Path(__file__).resolve().parents[2]))
    sphere=(np.asarray(original).reshape(-1,3),np.arange(len(original)//3).reshape(-1,3))
    rows=[]
    for scan in json.loads(args.release.read_text()):
        xyz,tri=source_mesh(args.source/scan['id'],scan['id'])
        geometry=np.frombuffer(base64.b64decode(scan['position']),dtype='<i2').reshape(-1,3)/32767
        indices=np.frombuffer(base64.b64decode(scan['index']),dtype='<u2').reshape(-1,3)
        for yaw,tilt in [(0,12),(73,20),(144,35),(223,45),(0,88)]:
            ref=silhouette(xyz,tri,yaw,tilt)
            row={'asset':scan['id'],'degrees':[yaw,tilt],'referencePixels':int(ref.sum())}
            for name, candidate in [('sphere',sphere),('scan',(geometry,indices))]:
                observed=silhouette(*candidate,yaw,tilt)
                row[name+'IoU']=float(np.logical_and(ref,observed).sum()/np.logical_or(ref,observed).sum())
            rows.append(row)
    args.output.write_text(json.dumps({'dimensions':[768,768],'scope':'Whole stone in normalized footprint, ortho, before burial','rows':rows},indent=2)+'\n')
    for scan in {r['asset'] for r in rows}:
        print(scan,[(m, np.round([r[m] for r in rows if r['asset']==scan],4).tolist()) for m in ['sphereIoU','scanIoU']])

if __name__=='__main__':main()
