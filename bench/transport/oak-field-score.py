"""Score captured radiance only on the same visible bark or individually registered blade."""

import argparse, csv, json
from pathlib import Path
from urllib.parse import urlparse
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from exr import read_exr, layer_rgb
from review import display

p = argparse.ArgumentParser(description=__doc__)
for k in ["frozen", "study", "media"]:
    p.add_argument(k, type=Path)
a = p.parse_args()
a.media.mkdir(exist_ok=True, parents=True)
y = np.array([0.2126, 0.7152, 0.0722])
rows = []
meta = {}


def get(file):
    return json.loads(file.read_text(encoding="utf-8-sig"))


def data(file):
    return np.fromfile(file, "<f4").reshape(180, 320, 4)[..., :3]


def tex(image, exp):
    return Image.fromarray(np.uint8(255 * np.clip(display(image, exp), 0, 1) + 0.5))


def film(heads):
    board = Image.new("RGB", (320 * len(heads), 3 * 209 + 32), "#172320")
    pen = ImageDraw.Draw(board)
    for n, h in enumerate(heads):
        pen.text(
            (n * 320 + 8, 7), h, font=ImageFont.load_default(size=16), fill="white"
        )
    return board


def line(board, idx, label, images, exp):
    top = idx * 209 + 34
    ImageDraw.Draw(board).text(
        (7, top), label, font=ImageFont.load_default(size=15), fill="white"
    )
    for i, image in enumerate(images):
        board.paste(tex(image, exp), (i * 320, top + 22))


def bladeInterior(pos, verts):
    # Cycles' Position AOV is in Blender XYZ. Convert to the exported Three.js frame.
    x = pos[..., [0, 2, 1]].copy()
    x[..., 2] *= -1
    inside = np.zeros(x.shape[:2], dtype=bool)
    for tri in verts.reshape(2, 3, 3):
        dx = x - tri[0]
        u, v = tri[1:] - tri[:1]
        n = np.cross(u, v)
        n /= np.linalg.norm(n)
        gram = np.linalg.inv(np.array([[u @ u, u @ v], [u @ v, v @ v]]))
        bary = np.stack([dx @ u, dx @ v], -1) @ gram.T
        inside |= (
            (abs(dx @ n) < 0.0007) & (bary.min(-1) >= -0.005) & (bary.sum(-1) <= 1.005)
        )
    return inside


bark = film(
    [
        "Street field",
        "Tree-only field",
        "Cycles",
        "Applied sky ×5",
        "Cycles sky ×5",
        "Applied bounce ×5",
        "Cycles bounce ×5",
    ]
)
pair = film(["BIOTA WebGPU", "Blender Cycles"])
leaves = film(
    [
        "WebGPU",
        "Cycles",
        "Scored blade pixels",
        "WebGPU base color",
        "Cycles base color",
    ]
)
for i, light in enumerate(("back", "front", "overcast")):
    f = a.frozen / light
    s = a.study / light
    info = get(f / "data.json")
    native = get(s / "native.json")
    field = get(a.study / ("back" if light == "front" else light) / "field.json")
    assert (
        native["hashes"]["geometry.bin"] == field["geometrySha256"]
        and native["field"] == field["bakeSha256"]
    )
    meta[light] = {"input": field, "native": native}
    scene = get(f / "scene.json")
    if scene["audit"].get("specimen") == "released-station-oak":
        assert native["bundle"] == info["bundle"]
        meta[light]["fixture"] = {
            "triangles": scene["audit"]["triangles"],
            "materials": scene["materials"],
            "textures": [{**t, "source": urlparse(t["source"]).path} for t in scene["textures"]],
            "lighting": scene["lighting"],
            "exposure": info["exposure"],
            "time": info["clock"],
            "wind": info["wind"],
        }
        meta[light]["cycles"] = []
        for pass_name, folder in (("full", f), ("sky", s)):
            for seed in (17, 83):
                source = folder / (f"cycles-{seed}" if pass_name == "full" else f"mid-sky-{seed}")
                receipt = get(source / "render.json")
                meta[light]["cycles"].append({"lighting": pass_name, **{k: receipt[k] for k in (
                    "samples", "seed", "bounces", "cpuThreads", "seconds", "blender", "resolution", "triangles", "colorSpace")}})
    studies = [{"name": "mid"}] + (get(s / "leaves.json") if light == "back" else [])
    for j, v in enumerate(studies):
        name = v["name"]
        mid = name == "mid"
        referenceCamera = get(f / "scene.json")["camera"] if mid else v["camera"]
        nativeCamera = next(
            entry for entry in native["settings"] if entry["name"] == name
        )
        assert np.allclose(
            nativeCamera["camera"], referenceCamera["world"], atol=1e-12, rtol=0
        )
        assert np.array_equal(nativeCamera["projection"], referenceCamera["projection"])
        full = [
            read_exr(
                (f / f"cycles-{seed}" if mid else s / f"{name}-full-{seed}")
                / "reference.exr"
            )
            for seed in [17, 83]
        ]
        noSun = [
            read_exr(s / f"{name}-sky-{seed}" / "reference.exr") for seed in [17, 83]
        ]
        rgb = lambda records, ch: np.mean(
            [layer_rgb(exr, ch) for exr in records], axis=0
        )

        def diffuse(records, kind):
            return np.mean(
                [
                    layer_rgb(exr, "Diffuse " + kind) * layer_rgb(exr, "Diffuse Color")
                    for exr in records
                ],
                axis=0,
            )

        skyR = diffuse(noSun, "Direct")
        bounceR = diffuse(full, "Indirect")
        fullR = rgb(full, "Combined")
        r = lambda key: data(s / (name + "-" + key + ".f32"))
        nativeSky = r("sky")
        nativeBounce = r("diffuse") - nativeSky
        color = r("albedo")
        referenceColor = rgb(full, "albedo")
        ids = [x["transport.Material Index.X"] for x in full]
        if mid:
            previous = data(f / "authored-ao-on.f32")
            # Resolve an identical primary-image mask in the previous and current native archives.
            assert np.array_equal(
                color, data(f / "authored-albedo.f32")
            ) and np.array_equal(r("without-wood"), data(f / "without-wood.f32"))
            inside = (
                (r("without-wood") != color).any(-1) & (ids[0] == 1) & (ids[1] == 1)
            )
            for axis in (0, 1):
                for off in [-1, 1]:
                    inside &= ids[0] == np.roll(ids[0], off, axis=axis)
            assert inside.sum() > 5000
            line(pair, i, {"back": "Backlit noon", "front": "Front-lit noon", "overcast": "Overcast"}[light],
                 [r("composite"), fullR], info["exposure"])
            line(
                bark,
                i,
                light + " illumination",
                [
                    previous,
                    r("composite"),
                    fullR,
                    nativeSky * 5,
                    skyR * 5,
                    nativeBounce * 5,
                    bounceR * 5,
                ],
                info["exposure"],
            )
        else:
            inside = (
                (ids[0] == 2)
                & (ids[1] == 2)
                & (abs(color - r("selected")).max(-1) < 0.002)
            )
            verts = np.array(v["triangles"])
            for exr in full:
                inside &= bladeInterior(layer_rgb(exr, "Position"), verts)
            for _ in range(2):
                tmp = np.zeros_like(inside)
                tmp[1:-1, 1:-1] = (
                    inside[1:-1, 1:-1]
                    & inside[:-2, 1:-1]
                    & inside[2:, 1:-1]
                    & inside[1:-1, :-2]
                    & inside[1:-1, 2:]
                )
                inside = tmp
            if inside.sum() < 100:
                raise ValueError(
                    f"Blade {name} only has {inside.sum()} well-resolved pixels"
                )
            mask = r("composite") * 0.1
            mask[inside] = np.array([0.75, 0.41, 0.09])
            line(
                leaves,
                j - 1,
                name + f"     {inside.sum():,} shared interior pixels",
                [r("composite"), fullR, mask, color, referenceColor],
                info["exposure"],
            )
        masks = [(name, inside)]
        if mid and (s / "mid-without-leaves.f32").is_file():
            native_mask = (r("without-leaves") != color).any(-1)
            seed_masks = [index == 2 for index in ids]
            visible = native_mask & seed_masks[0] & seed_masks[1]
            meta[light]["projectedSprays"] = {
                "imagePixels": int(native_mask.size),
                "nativePixels": int(native_mask.sum()),
                "cyclesMaterialPixelsBySeed": [int(mask.sum()) for mask in seed_masks],
                "jointPixels": int(visible.sum()),
            }
            interior = np.zeros_like(visible)
            interior[1:-1, 1:-1] = (visible[1:-1, 1:-1] & visible[:-2,1:-1] &
                visible[2:,1:-1] & visible[1:-1,:-2] & visible[1:-1,2:])
            if interior.any():
                masks.append(("spray-interiors", interior))
        for surface, inside in masks:
            av = lambda image: float(np.mean(image[inside] @ y))
            record = {
                "light": light,
                "specimen": surface,
                "pixels": int(inside.sum()),
                "nativeOpaqueY": av(r("opaque")),
                "nativeScreenDeltaY": av(r("composite") - r("opaque")),
                "nativeCompositeY": av(r("composite")),
                "cyclesCompositeY": av(fullR),
                "nativeAlbedoY": av(color),
                "cyclesAlbedoY": av(referenceColor),
                "nativeSkyY": av(nativeSky),
                "cyclesSkyY": av(skyR),
                "nativeBounceY": av(nativeBounce),
                "cyclesBounceY": av(bounceR),
                "cyclesHalfSeedDeltaY": abs(
                    av(layer_rgb(full[0], "Combined")) - av(layer_rgb(full[1], "Combined"))
                )
                / 2,
                "formerNativeCompositeY": av(previous) if surface == "mid" else None,
            }
            record["compositeErrorPercent"] = 100 * (
                record["nativeCompositeY"] / record["cyclesCompositeY"] - 1
            )
            print(
                light,
                surface,
                int(inside.sum()),
                *[
                    round(record[k], 5)
                    for k in (
                        "nativeCompositeY",
                        "cyclesCompositeY",
                        "nativeSkyY",
                        "cyclesSkyY",
                        "nativeBounceY",
                        "cyclesBounceY",
                        "compositeErrorPercent",
                    )
                ],
            )
            rows.append(record)
bark.save(a.media / "matched-oak-light.jpg", quality=92, subsampling=0)
if any(row["specimen"].startswith("leaf-") for row in rows):
    leaves.save(a.media / "resolved-oak-leaves.jpg", quality=93, subsampling=0)
else:
    pair.save(a.media / "released-oak-comparison.jpg", quality=94, subsampling=0)
with (a.media / "matched-oak.csv").open("w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=rows[0])
    w.writeheader()
    w.writerows(rows)
(a.media / "matched-oak-inputs.json").write_text(
    json.dumps(meta, indent=2) + "\n", encoding="utf8"
)
