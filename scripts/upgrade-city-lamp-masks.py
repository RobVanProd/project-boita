"""Restore the original running-light mask in an installed private City fleet copy."""

import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import runpy
import shutil

from PIL import Image, ImageChops
from city_vehicle_udim import append_texture, source_tiles, tile_layout

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("installed", type=Path)
parser.add_argument("output", type=Path, help="New private output directory")
parser.add_argument(
    "source",
    type=Path,
    nargs="+",
    help="Unreal export directories with city-XX-slots.json and city-XX-textures",
)
args = parser.parse_args()
if args.output.exists():
    raise ValueError("Choose a new private output directory")
args.output.mkdir(parents=True)
helpers = runpy.run_path(
    str(Path(__file__).with_name("import-city-vehicles-materials.py"))
)
jobs = json.loads(
    Path(__file__).with_name("import-city-vehicles-job.json").read_text()
)["vehicles"]
tile_sizes = {m["id"]: m["atlasTileSize"] for m in jobs}
manifest = json.loads((args.installed / "manifest.json").read_text())
for model in manifest["vehicles"]:
    ident = model["id"]
    glb = args.installed / model["file"]
    if hashlib.sha256(glb.read_bytes()).hexdigest() != model["sha256"]:
        raise ValueError("Unexpected input checksum " + ident)
    source = next(
        (
            p
            for p in args.source
            if (p / (ident + "-slots.json")).exists()
            and (p / (ident + "-textures")).exists()
        ),
        None,
    )
    if source is None:
        raise ValueError("Missing source slots or textures for " + ident)
    slots = {
        s["asset"]: s
        for s in json.loads((source / (ident + "-slots.json")).read_text())[
            "materials"
        ].values()
    }
    sets = source_tiles(source / (ident + "-textures"))
    offsets, dims, inner, pad = tile_layout(sets, tile_sizes[ident])
    doc, binary = helpers["read_glb"](glb)
    temp = {}
    encoded = bytearray()
    append_texture(
        temp, encoded, "Emissive", sets["Emissive"], offsets, dims, inner, pad, False
    )
    new_len = temp["bufferViews"][0]["byteLength"]
    payload = encoded[:new_len]
    image = next(
        i for i in doc["images"] if i.get("name") == "Vehicle Emissive UDIM atlas"
    )
    view = doc["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    old_len = view["byteLength"]
    before = Image.open(BytesIO(binary[start : start + old_len])).convert("RGB")
    after = Image.open(BytesIO(payload)).convert("RGB")
    if before.size != after.size or ImageChops.difference(before, after).getbbox():
        raise ValueError("Original RGB masks changed in " + ident)
    end = min(len(binary), start + (old_len + 3) // 4 * 4)
    padded = payload + b"\0" * (-len(payload) % 4)
    shift = len(padded) - (end - start)
    binary[start:end] = padded
    for other in doc["bufferViews"]:
        if other.get("byteOffset", 0) >= end:
            other["byteOffset"] += shift
    view["byteLength"] = new_len
    for mat in doc["materials"]:
        if (
            not mat["name"].lower().endswith(("_m_veh_light", "_m_veh_bulb"))
            or "emissiveTexture" not in mat
        ):
            continue
        slot = slots[mat["extras"]["sourceInstance"]]
        authored = helpers["make_material"](
            slot, {"C": 0, "N": 1, "AORM": 2, "Emissive": 3}, None
        )
        mat["extras"]["biotaLampMask"] = authored["extras"]["biotaLampMask"]
    output = args.output / model["file"]
    helpers["write_glb"](output, doc, binary)
    model["sha256"] = hashlib.sha256(output.read_bytes()).hexdigest()
    model["bytes"] = output.stat().st_size
    print(ident, model["sha256"])
for asset in args.installed.iterdir():
    if (
        asset.is_file()
        and asset.name != "manifest.json"
        and not (args.output / asset.name).exists()
    ):
        shutil.copy2(asset, args.output / asset.name)
(args.output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
