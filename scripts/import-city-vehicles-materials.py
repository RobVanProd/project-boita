"""Rebuild City Sample's PBR surfaces on Epic's exported, UV-preserving vehicle geometry.

Run before import-city-vehicles.py normalization. All inputs are private local source files.
--slots accepts a materials dictionary keyed by glTF material index, or a meshes dictionary
keyed by glTF mesh name with one source-material record per exported LOD section.
"""
import argparse
import json
from pathlib import Path
import struct

from city_vehicle_udim import add_atlases

CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942


def read_glb(path):
    data = path.read_bytes()
    if struct.unpack_from("<4sII", data) != (b"glTF", 2, len(data)):
        raise ValueError(f"Invalid glTF 2 binary {path}")
    length, kind = struct.unpack_from("<II", data, 12)
    if kind != CHUNK_JSON:
        raise ValueError("Missing JSON chunk")
    asset = json.loads(data[20:20 + length])
    size, kind = struct.unpack_from("<II", data, 20 + length)
    if kind != CHUNK_BIN or size + 28 + length != len(data):
        raise ValueError("Missing binary chunk")
    used = asset["buffers"][0]["byteLength"]
    return asset, bytearray(data[28 + length:28 + length + used])


def pad(data, filler=b"\0"):
    return data + filler * (-len(data) % 4)


def write_glb(path, doc, binary):
    doc["buffers"][0]["byteLength"] = len(binary)
    metadata = pad(json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), b" ")
    binary = pad(binary)
    blob = struct.pack("<4sII", b"glTF", 2, 28 + len(metadata) + len(binary))
    blob += struct.pack("<II", len(metadata), CHUNK_JSON) + metadata + struct.pack("<II", len(binary), CHUNK_BIN) + binary
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_bytes(blob)
    temporary.replace(path)


def bound_slots(doc, report):
    sections = {int(k): v for k, v in report.get("materials", {}).items()}
    if "meshes" in report:
        for mesh in doc["meshes"]:
            slots = report["meshes"][mesh["name"]]
            if len(slots) != len(mesh["primitives"]):
                raise ValueError(f'LOD section mismatch for {mesh["name"]}')
            for primitive, record in zip(mesh["primitives"], slots):
                index = primitive["material"]
                if index in sections and sections[index]["name"] != record["name"]:
                    raise ValueError(f'Conflicting Unreal material for glTF index {index}')
                sections[index] = record
    if set(sections) != set(range(len(doc["materials"]))):
        raise ValueError("Incomplete mapping from Unreal vehicle materials to exported geometry")
    return sections


def srgb(hex_code):
    values = bytes.fromhex(hex_code.removeprefix("#"))
    if len(values) != 3:
        raise ValueError(f"Expected an sRGB hex colour, received {hex_code}")
    rgb = [v / 255 for v in values]
    return [v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4 for v in rgb]


def make_material(slot, maps, paint):
    """Translate the original material instance inputs to glTF's metallic/roughness model."""
    source_parent = next(iter(slot["parents"]), slot["asset"])
    family = source_parent.split("/")[-1].split(".")[-1].lower()
    vectors, scalars, textures = slot["vectors"], slot["scalars"], slot["textures"]
    def color(*names, default=(1, 1, 1)):
        return [min(1, max(0, value)) for value in next((vectors[k] for k in names if k in vectors), default)[:3]]
    def assigned(parameter, suffix):
        name = textures.get(parameter) or ""
        return name.split(".")[-1].lower().endswith("_" + suffix.lower())
    pbr = {}
    material = {"name": slot["name"] + "_" + family, "pbrMetallicRoughness": pbr,
                "extras": {"sourceInstance": slot["asset"], "sourceParent": source_parent}}
    if any(key in family for key in ("glass", "window", "windshield")):
        is_inner = "inner" in family
        alpha = scalars.get("Opacity Facing", .55 if is_inner else .18)
        pbr.update(baseColorFactor=[*color("Tint Facing", "Color", "Tint"), max(.035, min(1, alpha))],
                   metallicFactor=.08, roughnessFactor=max(.025, scalars.get("Roughness", .07)))
        material["alphaMode"] = "BLEND"
        material["extensions"] = {"KHR_materials_clearcoat": {"clearcoatFactor": 1, "clearcoatRoughnessFactor": .06}}
        return material
    pbr["baseColorFactor"] = [*color("Color Tint", "Tint", "BaseColor"), 1]
    if assigned("Color Tex", "C"):
        pbr["baseColorTexture"] = {"index": maps["C"]}
    if assigned("Packed Tex", "AORM"):
        pbr["metallicRoughnessTexture"] = {"index": maps["AORM"]}
        pbr["metallicFactor"] = scalars.get("Metallic High", 1)
        pbr["roughnessFactor"] = scalars.get("Roughness High", 1)
        material["occlusionTexture"] = {"index": maps["AORM"]}
    else:
        metal = any(k in family for k in ("mirror", "chrome", "steel", "caliper", "metal", "light"))
        pbr["metallicFactor"] = scalars.get("Metallic Mult", 1) if metal else 0
        low, high = scalars.get("Roughness Min", .25), scalars.get("Roughness Max", .7)
        pbr["roughnessFactor"] = max(.025, min(1, scalars.get("Roughness", (low + high) * .5)))
    if assigned("Normal Tex", "N"):
        material["normalTexture"] = {"index": maps["N"], "scale": scalars.get("Normal Strength", 1)}
    if "paint" in family:
        pbr["baseColorFactor"] = [*(srgb(paint) if paint else color("BaseColor")), 1]
        pbr["metallicFactor"] = scalars.get("BaseMetallic", .57)
        pbr["roughnessFactor"] = scalars.get("FlakeRoughness", .32)
        material["extensions"] = {"KHR_materials_clearcoat": {
            "clearcoatFactor": scalars.get("ClearcoatIntensity", 1),
            "clearcoatRoughnessFactor": (scalars.get("Min Roughness", .06) + scalars.get("Max Roughness", .14)) * .5}}
    if assigned("Emissive Tex", "Emissive"):
        material.update(emissiveTexture={"index": maps["Emissive"]}, emissiveFactor=[.12, .12, .12])
        if family.endswith(('_veh_light', '_veh_bulb')):
            material['extras']['biotaLampMask'] = {'runningAlpha': True,
                'headColor': color('Color Headlight LE', default=(1,.75,.4)),
                'rearColor': color('Color Red LE', default=(1,0,0))}
    return material


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("geometry", "output", "slots", "textures"):
        parser.add_argument("--" + key, type=Path, required=True)
    parser.add_argument("--properties", type=Path, help="Material instances exported from Unreal")
    parser.add_argument("--paint", help="Optional sRGB body colour override")
    parser.add_argument("--size", type=int, default=1024)
    parser.add_argument("--opengl-normal", action="store_true", help="Input normal atlas already uses the glTF green channel convention")
    args = parser.parse_args()
    if args.size < 1:
        parser.error("Texture size must be positive")
    doc, binary = read_glb(args.geometry)
    slots = bound_slots(doc, json.loads(args.slots.read_text(encoding="utf-8-sig")))
    properties = json.loads((args.properties or args.geometry.with_name(args.geometry.stem + "-materials.json")).read_text(encoding="utf-8-sig"))
    maps = add_atlases(doc, binary, args.textures, args.size, not args.opengl_normal)
    doc["materials"] = [make_material(properties[slots[i]["name"]], maps, args.paint) for i in range(len(doc["materials"]))]
    ext = doc.setdefault("extensionsUsed", [])
    if "KHR_materials_clearcoat" not in ext:
        ext.append("KHR_materials_clearcoat")
    write_glb(args.output, doc, binary)
    print(f'{args.output}: {len(slots)} material slots, {len(maps)} embedded source atlases')


if __name__ == "__main__":
    main()
