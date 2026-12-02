"""Serialize generated Cycles float pixels that Blender does not retain in .blend files."""
import gzip
import hashlib
import json

import bpy
import numpy as np


def lighting_source(fixture, public):
    record = json.loads((fixture/"scene.json").read_text(encoding="utf-8-sig"))["lighting"]
    image = public/record["sky"]["path"].removeprefix("public/")
    return {
        "lightSHA256": hashlib.sha256(json.dumps(record,sort_keys=True).encode()).hexdigest(),
        "skyTextureSHA256": hashlib.sha256(image.read_bytes()).hexdigest(),
    }


def generated_pixels(image):
    pixels = np.empty(len(image.pixels),dtype="<f4")
    image.pixels.foreach_get(pixels)
    return pixels


def generated_textures():
    return {im.name:im for im in bpy.data.images if im.source=="GENERATED" and im.users}


def generated_hashes():
    return {
        name:hashlib.sha256(generated_pixels(image).tobytes()).hexdigest()
        for name,image in generated_textures().items()
    }


def save_generated(directory, source):
    directory.mkdir(parents=True,exist_ok=True)
    textures = []
    for index,(name,image) in enumerate(sorted(generated_textures().items())):
        pixels = generated_pixels(image)
        is_light = name in ("Decoded production sky","Measured cloud attenuation")
        if not np.isfinite(pixels).all() or (is_light and pixels.reshape(-1,4)[:,:3].max()<=0):
            raise ValueError(f"Uninitialized generated image in reference: {name}")
        data = pixels.tobytes()
        digest = hashlib.sha256(data).hexdigest()
        filename = f"generated-{index}-{digest}.f32.gz"
        (directory/filename).write_bytes(gzip.compress(data,compresslevel=3,mtime=0))
        textures.append(dict(name=name,filename=filename,sha256=digest,size=list(image.size),
                             colorspace=image.colorspace_settings.name))
    if not any(row["name"]=="Decoded production sky" for row in textures):
        raise ValueError("The saved street has no generated sky")
    result = dict(source=source,images=textures)
    (directory/"generated.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")
    return result


def restore_generated(directory, source):
    result = json.loads((directory/"generated.json").read_text(encoding="utf8"))
    images = generated_textures()
    if result["source"]!=source or set(images)!={x["name"] for x in result["images"]}:
        raise ValueError("The street cache and generated lighting inputs differ")
    hashes = {}
    for row in result["images"]:
        image = images[row["name"]]
        if list(image.size)!=row["size"] or image.colorspace_settings.name!=row["colorspace"]:
            raise ValueError("Generated color metadata differs for "+image.name)
        data = gzip.decompress((directory/row["filename"]).read_bytes())
        if hashlib.sha256(data).hexdigest()!=row["sha256"]:
            raise ValueError("Corrupt generated image "+image.name)
        image.pixels.foreach_set(np.frombuffer(data,dtype="<f4"))
        image.update()
        if hashlib.sha256(generated_pixels(image).tobytes()).hexdigest()!=row["sha256"]:
            raise ValueError("Restored float pixels differ for "+image.name)
        hashes[image.name]=row["sha256"]
    return hashes
