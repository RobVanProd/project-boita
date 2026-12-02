"""Compare both weather exports through one shared donor EXR cache, including original map values."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from cycles_donor_image_cache import exr_for_donor_map
from exr import read_exr


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def maps(directory):
    manifest = json.loads((directory / 'donors.json').read_text(encoding='utf-8-sig'))
    result = {}
    for obj in manifest['objects']:
        for patch in obj['spatial'] or []:
            for key in ('surface','normal'):
                info = patch['baked']
                result[(info[key], key)] = info
    return result


parser = argparse.ArgumentParser(description=__doc__)
for key in ('noon','overcast','cache','output'):
    parser.add_argument(key,type=Path)
parser.add_argument('--archived-noon',type=Path,help="Optional original uncached/noon-only EXR outputs")
args=parser.parse_args()
register=maps(args.noon)
overcast=maps(args.overcast)
if set(register)!=set(overcast): raise ValueError("Donor filenames differ across this control")
changed=[]
reused=0
changed_texels=0
max_delta=np.zeros(4)
for entry, info in sorted(register.items()):
    name,key=entry
    paths=[]
    for folder,source in ((args.noon,info),(args.overcast,overcast[entry])):
        path=exr_for_donor_map(folder,args.cache,source,key)
        pixels=np.fromfile(folder/name,'<f2').reshape(source['height'],source['width'],4)
        if key=='normal':
            pixels=pixels[..., [0,2,1,3]].astype('f4')
            pixels[...,1]*=-1
            pixels[...,:3]=pixels[...,:3]*.5+.5
            pixels=pixels.astype('<f2')
        channels=read_exr(path)
        for c,label in enumerate('RGBA'):
            np.testing.assert_array_equal(channels[label],pixels[...,c])
        paths.append(path)
    if args.archived_noon and digest(args.archived_noon/(name+'.exr'))!=digest(paths[0]):
        raise ValueError("Original noon encoding changed for "+name)
    same=digest(args.noon/name)==digest(args.overcast/name)
    if same!=(paths[0]==paths[1]):
        raise ValueError("Shared cache should only reuse identical "+key+" data")
    if same:reused+=1
    else:
        changed.append(name)
        a=np.fromfile(args.noon/name,'<f2').reshape(-1,4).astype('f4')
        b=np.fromfile(args.overcast/name,'<f2').reshape(-1,4).astype('f4')
        error=np.abs(a-b)
        changed_texels+=int(np.any(error!=0,axis=1).sum())
        max_delta=np.maximum(max_delta,error.max(axis=0))
if not changed:raise ValueError("Fixture no longer contains differing weather inputs")
report=dict(namedMaps=len(register),weatherDependent=len(changed),unchangedReused=reused,
            comparisons=len(register)*2,changedSourceTexels=changed_texels,maxSourceDeltaRGBA=max_delta.tolist(),allFourChannelsExact=True,archivedNoonByteIdentical=bool(args.archived_noon),changed=changed)
args.output.parent.mkdir(parents=True,exist_ok=True)
args.output.write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
print(report['namedMaps'],report['weatherDependent'],report['comparisons'])
