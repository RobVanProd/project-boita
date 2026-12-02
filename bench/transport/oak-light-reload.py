"""Audit the actual lighting graphs of a saved Cycles street, without loading street geometry."""
import argparse
import json
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from cycles_reference_images import generated_pixels, generated_textures, lighting_source, restore_generated

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("cache",type=Path)
p.add_argument("fixture",type=Path)
p.add_argument("public",type=Path)
p.add_argument("output",type=Path)
args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
world=json.loads((args.cache/"world.json").read_text())
with bpy.data.libraries.load(str((args.cache/"world.blend").resolve()),link=False) as (src,dst):
    dst.worlds=["Runtime probe sky"]
    dst.materials=["Solar cloud transmittance"]
def stats():
    result={}
    for name,image in generated_textures().items():
        rgb=generated_pixels(image).reshape(-1,4)[:,:3]
        mean=np.mean(rgb,dtype=np.float64,axis=0)
        result[name]=dict(width=image.size[0],height=image.size[1],meanLinearRGB=mean.tolist(),
                          maximum=float(rgb.max()))
    return result
source=lighting_source(args.fixture,args.public)
original=stats()
restored=restore_generated(args.cache,source)
fixed=stats()
args.output.parent.mkdir(parents=True,exist_ok=True)
args.output.write_text(json.dumps(dict(blender=bpy.app.version_string,worldSHA256=world["blendSHA256"],
    source=source,stored=original,restored=fixed,restoredSHA256=restored),indent=2)+"\n",encoding="utf8")
