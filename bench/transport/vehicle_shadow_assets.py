"""Independently decode the real embedded base-color images used by rigid vehicle casters."""

import argparse
import hashlib
import io
import json
import struct
from pathlib import Path
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("models", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
all_assets = {}
for path in sorted(args.models.glob("*.glb")):
    data = path.read_bytes()
    magic, ver, length = struct.unpack_from("<4sII", data)
    assert magic == b"glTF" and ver == 2 and length == len(data)
    length, label = struct.unpack_from("<I4s", data, 12)
    assert label == b"JSON"
    gltf = json.loads(data[20 : 20 + length])
    offset = 20 + length
    blen, key = struct.unpack_from("<I4s", data, offset)
    assert key == b"BIN\x00"
    buf = memoryview(data)[offset + 8 : offset + 8 + blen]
    materials = []
    images = {}
    for idx, mat in enumerate(gltf["materials"]):
        pbr = mat.get("pbrMetallicRoughness", {})
        bct = pbr.get("baseColorTexture")
        if not bct:
            continue
        texture = gltf["textures"][bct["index"]]
        if "source" not in texture:
            continue
        image = gltf["images"][texture["source"]]
        bv = gltf["bufferViews"][image["bufferView"]]
        start = bv.get("byteOffset", 0)
        encoded = bytes(buf[start : start + bv["byteLength"]])
        sha = hashlib.sha256(encoded).hexdigest()
        if sha not in images:
            with Image.open(io.BytesIO(encoded)) as im:
                im.load()
                alpha = im.convert("RGBA").getchannel("A")
                hist = alpha.histogram()
                rec = {
                    "format": im.format,
                    "mode": im.mode,
                    "width": im.width,
                    "height": im.height,
                    "alphaRange": list(alpha.getextrema()),
                    "nonopaqueTexels": sum(hist[:255]),
                    "transparentKey": ("transparency" in im.info),
                    "imageSHA256": sha,
                }
                images[sha] = rec
        materials.append(
            {
                "index": idx,
                "name": mat.get("name", ""),
                "image": sha,
                "alphaMode": mat.get("alphaMode", "OPAQUE"),
                "factorAlpha": pbr.get("baseColorFactor", [1, 1, 1, 1])[3],
                "meshPrimitives": sum(
                    v.get("material") == idx for mesh in gltf["meshes"] for v in mesh["primitives"]
                ),
            }
        )
    for image in images.values():
        image["sourceFormatProvesOpaque"] = image["format"] == "JPEG" or (
            image["format"] == "PNG" and image["mode"] in ("L", "RGB") and not image["transparentKey"]
        )
        if image["sourceFormatProvesOpaque"] and (
            image["alphaRange"] != [255, 255] or image["nonopaqueTexels"]
        ):
            raise ValueError("Opaque certification disagreed with real decoded texels")
    eligible = [
        m
        for m in materials
        if m["alphaMode"] == "OPAQUE"
        and m["factorAlpha"] == 1
        and images[m["image"]]["sourceFormatProvesOpaque"]
    ]
    all_assets[path.name] = {
        "glbSHA256": hashlib.sha256(data).hexdigest(),
        "baseColorImages": images,
        "materials": materials,
        "certifiedBaseColorImages": sum(i["sourceFormatProvesOpaque"] for i in images.values()),
        "opaqueMappedMaterialCount": len(eligible),
        "opaqueMappedSourcePrimitives": sum(v["meshPrimitives"] for v in eligible),
    }
args.output.parent.mkdir(exist_ok=True, parents=True)
args.output.write_text(json.dumps(all_assets, indent=2))
print(
    [
        (
            k,
            v["certifiedBaseColorImages"],
            v["opaqueMappedMaterialCount"],
            v["opaqueMappedSourcePrimitives"],
        )
        for k, v in all_assets.items()
    ]
)
