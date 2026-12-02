"""Bake verified source parameters and textures for two private, grounded, rigged lab models."""

from pathlib import Path
import argparse
import tempfile
import io, json, runpy, struct
import numpy as np
from PIL import Image, ImageOps

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("work", type=Path, help="Private Unreal export directory")
parser.add_argument("model", choices=("pickup", "sedan"))
parser.add_argument(
    "output", type=Path, help="Directory for the incorporated GLBs and manifest"
)
parser.add_argument(
    "--size", type=int, choices=(256, 512, 1024, 2048, 4096), default=2048
)
args = parser.parse_args()
base = args.work
output = args.output
tag = args.model
size = args.size
output.mkdir(parents=True, exist_ok=True)
lib = runpy.run_path(
    str(Path(__file__).resolve().parents[2] / "scripts/import-city-vehicles.py")
)
src = base / tag
source = json.loads((src / "source.json").read_text())
slots = source["slots"]
switch = (
    json.loads((src / "switches.json").read_text())
    if (src / "switches.json").is_file()
    else None
)
lookup = {t["file"][:-4]: t for t in source["textureData"]}


def stem(path):
    return path.split(".")[-1]


def channel(path):
    with Image.open(src / "textures" / (path + ".png")) as im:
        return im.resize((size, size), Image.Resampling.BOX)


srgb = np.linspace(0, 1, 256, dtype="f")
linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def gamma(x):
    return np.uint8(
        np.rint(
            np.where(
                x <= 0.0031308,
                12.92 * x,
                1.055 * np.power(np.maximum(0, x), 1 / 2.4) - 0.055,
            ).clip(0, 1)
            * 255
        )
    )


def scalar(path):
    im = channel(path).convert("L")
    return (
        linear[np.asarray(im)]
        if lookup[path]["sRGB"]
        else np.asarray(im, dtype="f") / 255
    )


def quant(x):
    return np.rint(x.clip(0, 1) * 255).astype("u1")


doc, binary = lib["unpack"](src / "geometry.glb")
doc["images"] = []
doc["textures"] = []
doc["samplers"] = [
    {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}
]
blob = bytearray(binary[8 : 8 + doc["buffers"][0]["byteLength"]])
material_records = []


def tex(im, name, kind):
    mem = io.BytesIO()
    # Lossless linear data and opacity; source colour remains sRGB.
    if kind == "diffuse" and im.mode == "RGB":
        im.save(mem, format="JPEG", quality=95, subsampling=0)
        mime = "image/jpeg"
    else:
        im.save(mem, format="PNG", compress_level=3)
        mime = "image/png"
    raw = mem.getvalue()
    blob.extend(b"\0" * (-len(blob) % 4))
    b = len(doc["bufferViews"])
    doc["bufferViews"].append(
        {"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw)}
    )
    blob.extend(raw)
    ix = len(doc["images"])
    doc["images"].append({"name": name, "mimeType": mime, "bufferView": b})
    doc["textures"].append({"sampler": 0, "source": ix})
    return {"index": ix}


def eigen(name):
    a = channel(name).convert("RGB")
    r, g, b = a.split()
    if not lookup[name]["flipGreenChannel"]:
        g = ImageOps.invert(g)
    return Image.merge("RGB", (r, g, b))


for i, s in enumerate(slots):
    m = s["material"]
    name = m["name"]
    e = m["expressions"]
    g = doc["materials"][i]
    g.clear()
    g["name"] = name
    g["doubleSided"] = m["twoSided"] or "GLASS" in name.upper()
    mode = (
        "BLEND"
        if "TRANSLUCENT" in m["blend"]
        else ("MASK" if "MASKED" in m["blend"] else "OPAQUE")
    )
    pbr = g["pbrMetallicRoughness"] = {
        "baseColorFactor": [1, 1, 1, 1],
        "metallicFactor": 1,
        "roughnessFactor": 1,
    }
    alpha = None
    mask = None
    color = None
    normal = None
    orm = None
    rough = (0.0, 1.0)
    metal = (0.0, 1.0)
    ao = True
    if tag == "pickup":
        if mode == "BLEND":
            color = stem(m["textures"]["DiffuseTex"])
            normal = stem(m["textures"]["NormalTex"])
            orm = stem(m["textures"]["RGBTex"])
            op = stem(m["textures"]["Opac_Tex"])
            alpha = quant(scalar(op) * m["scalars"]["Transparency_Amount"])
            rough = (m["scalars"]["RoughnessLow"], m["scalars"]["RoughnessHigh"])
            metal = (m["scalars"]["Metal"],) * 2
        else:

            def root_texture(ch):
                return stem(e[m["roots"][ch]["node"]]["texture"])

            color = root_texture("BASE_COLOR")
            normal = root_texture("NORMAL")
            orm = root_texture("ROUGHNESS")
            if mode == "MASK":
                alpha = quant(scalar(root_texture("OPACITY_MASK")))
                g["alphaCutoff"] = 0.333
    else:
        if switch is None:
            raise ValueError("Require real source static switch settings for sedan")
        settings = switch["materials"][name]
        sc = m["scalars"]
        ts = m["textures"]

        def on(prefix):
            return next(v for key, v in settings.items() if key.startswith(prefix))

        if on("04 - Use Detail Diffuse") or on("04 - Use Detail Normal"):
            raise ValueError("Unhandled detail layer")
        if on("01 - Use Diffuse"):
            color = stem(ts["02 - Diffuse Texture"])
        if on("03 - Use Diffuse Mask"):
            mask = stem(ts["03b - Colour Mask"])
        if on("01 - Use Normal"):
            normal = stem(ts["02 - Normal Texture"])
        orm = stem(ts["01 - RGB Texture"])
        ao = on("04a - Use AO")
        rough = (
            (sc["03d - Roughness Low"], sc["03c - Roughness High"])
            if on("03a - Use Roughness")
            else (sc["03b - Roughness"],) * 2
        )
        metal = (
            (sc["02d - Metalness Low"], sc["02c - Metalness High"])
            if on("02a - Use Metal")
            else (sc["02b - Metalness"],) * 2
        )
        opacitySwitch = next(
            (v for k, v in settings.items() if "Use Alpha" in k or "Use Opacity" in k),
            False,
        )
        if opacitySwitch:
            op = stem(ts.get("03 - Opacity Texture") or ts["03 - Alpha Texture"])
            low = sc["03b - Opacity Low"]
            high = sc["03a - Opacity High"]
            x = np.clip((scalar(op) - low) / max(high - low, 1e-8), 0, 1)
            alpha = quant(x * x * (3.0 - 2.0 * x))
        elif sc["02 - Opacity"] != 1:
            pbr["baseColorFactor"][3] = sc["02 - Opacity"]
        elif mode == "MASK":
            mode = "OPAQUE"
        if mode == "MASK":
            g["alphaCutoff"] = 0.333
    g["alphaMode"] = mode
    if color:
        rgb = channel(color).convert("RGB")
        if mask:
            mix = scalar(mask)
            pixels = np.asarray(rgb)
            rgb = Image.merge(
                "RGB",
                tuple(
                    Image.fromarray(
                        gamma(
                            linear[pixels[:, :, ch]]
                            * (1 + mix * (m["vectors"]["03c - Masked Colour"][ch] - 1))
                        )
                    )
                    for ch in range(3)
                ),
            )
        if alpha is not None:
            rgb = rgb.convert("RGBA")
            rgb.putalpha(Image.fromarray(alpha))
        pbr["baseColorTexture"] = tex(rgb, name + " base colour", "diffuse")
    if normal:
        g["normalTexture"] = tex(eigen(normal), name + " tangent normal", "normal")
    if orm:
        data = np.array(channel(orm).convert("RGB"))
        data[:, :, 1] = quant(
            rough[0] + (rough[1] - rough[0]) * data[:, :, 1].astype("f") / 255
        )
        data[:, :, 2] = quant(
            metal[0] + (metal[1] - metal[0]) * data[:, :, 2].astype("f") / 255
        )
        packed = tex(
            Image.fromarray(data), name + " occlusion roughness metallic", "orm"
        )
        pbr["metallicRoughnessTexture"] = packed
        if ao:
            g["occlusionTexture"] = packed
    # Source materials do not read COLOR_0. It may carry authoring masks and must not tint the PBR shader.
    material_records.append(
        {
            "slot": s["slot"],
            "material": name,
            "alphaMode": mode,
            "diffuse": color,
            "colourMask": mask,
            "normal": normal,
            "orm": orm,
            "roughnessRange": rough,
            "metalnessRange": metal,
            "AO": ao,
        }
    )
for mesh in doc["meshes"]:
    for prim in mesh["primitives"]:
        prim["attributes"].pop("COLOR_0", None)
doc["buffers"][0]["byteLength"] = len(blob)
blob.extend(b"\0" * (-len(blob) % 4))
binary = struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob)
entry = {
    "id": tag,
    "sourceAsset": source["source"],
    "paintMaterials": [slots[0]["material"]["name"]],
}
with tempfile.TemporaryDirectory(dir=output) as staging:
    raw = Path(staging) / "pbr-source.glb"
    raw.write_bytes(lib["pack"](doc, binary))
    record = lib["normalize"](raw, output, entry)
record["textureSize"] = size
record["sourceMaterials"] = material_records
manifest = output / "manifest.json"
state = json.loads(manifest.read_text()) if manifest.exists() else {}
state[tag] = record
temp = manifest.with_suffix(".tmp")
temp.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
temp.replace(manifest)
print(tag, record["dimensions"], record["bytes"], record["sha256"])
