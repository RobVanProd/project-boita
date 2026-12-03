"""Measure projected breaker effects at matched cameras before and after compositing."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("ribbon", type=Path)
parser.add_argument("surface", type=Path)
parser.add_argument("out", type=Path)
args = parser.parse_args()
legacy, integrated = [json.loads((d / "registration.json").read_text()) for d in (args.ribbon, args.surface)]
if (legacy["implementation"], integrated["implementation"]) != ("ribbon", "surface"):
    raise ValueError("Supply a ribbon capture followed by the surface capture.")
for key in ("roi", "registration"):
    if legacy[key] != integrated[key]:
        raise ValueError(f"Changed capture {key}")
for key in ("backend", "adapter", "seed", "time", "resolution", "profile", "browser"):
    if legacy["runtime"][key] != integrated["runtime"][key]:
        raise ValueError(f"Changed renderer {key}")
roi = legacy["roi"]
luma = np.array([.2126, .7152, .0722])
threshold = .002
report = {"threshold": threshold, "roi": roi, "scenes": {},
          "engineBundles": [r["bundle"] for r in (legacy, integrated)]}


def assert_file(directory, item):
    file = directory / item["file"]
    if hashlib.sha256(file.read_bytes()).hexdigest() != item["sha256"]:
        raise ValueError(f"Fingerprints changed for {file}")
    return file


def read_plane(directory, item):
    shape = (roi["h"], roi["w"], 4)
    with assert_file(directory, item).open("rb") as buf:
        a = np.frombuffer(buf.read(), dtype="<f2").reshape(shape).astype(np.float32)
    if not np.isfinite(a).all():
        raise ValueError(f"Invalid numeric attachment {item['file']}")
    return a


def difference(a, b):
    absolute = np.abs(b - a)
    changed = (absolute > threshold).any(axis=2)
    return {"changedPixels": int(changed.sum()), "meanAbs": float(absolute.mean()),
            "maximumAbs": float(absolute.max())}


args.out.mkdir(parents=True,exist_ok=True)
panel_width, panel_height = 790, 318
montage = Image.new("RGB", (panel_width * 2 + 30, 2 * (panel_height + 40) + 8), (21,28,32))
draw = ImageDraw.Draw(montage)
font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf",20)
for row, name in enumerate(("tideline-noon", "tideline-wet")):
    controls = {mode: [d, r["captures"][name+"-"+variant]] for mode, d, r, variant in [
        ("hidden", args.ribbon, legacy, "hidden"), ("zero", args.ribbon, legacy, "zero"),
        ("ribbon", args.ribbon, legacy, "authored"), ("surface", args.surface, integrated, "authored"),
        ("surfaceZero", args.surface, integrated, "zero")]}
    first = controls["ribbon"][1]["state"]
    for mode, (_, record) in controls.items():
        if any(record["state"][key] != first[key] for key in
               ("camera", "projection", "eye", "target", "sky", "exposure", "sun", "wind", "wetness")):
            raise ValueError(f"Mismatched scene {name}, mode {mode}")
    results = {}
    for attachment in ("primary", "lit", "transport", "normal", "velocity"):
        arrays = {mode: read_plane(d, r["slices"][attachment]) for mode, (d, r) in controls.items()}
        results[attachment] = {
            "zeroRibbonVersusHidden":difference(arrays["hidden"], arrays["zero"]),
            "ribbonVersusHidden":difference(arrays["hidden"], arrays["ribbon"]),
            "surfaceFoamVersusZero":difference(arrays["surfaceZero"], arrays["surface"]),
            "surfaceZeroVersusHiddenRibbon":difference(arrays["hidden"], arrays["surfaceZero"]),
        }
        if attachment in ("primary","lit"):
            luminance = {}
            for label, before, after in (("zeroRibbon", "hidden", "zero"), ("ribbon", "hidden", "ribbon"),
                                         ("surface", "surfaceZero", "surface")):
                delta = (arrays[after] - arrays[before])[..., :3] @ luma
                luminance[label] = {"brighterPixels": int((delta > threshold).sum()),
                                    "darkerPixels": int((delta < -threshold).sum()),
                                    "minimum": float(delta.min()), "maximum": float(delta.max())}
            results[attachment]["luminanceDelta"] = luminance
    report["scenes"][name] = {"buffers":results,"registration":{mode:r for mode,(_,r) in controls.items()}}
    for col, mode in enumerate(("ribbon","surface")):
        x, y = 10 + col * (panel_width + 10), 7 + row * (panel_height + 40)
        label = "Raised ribbon" if mode=="ribbon" else "Foam on the water surface"
        draw.text((x,y), name.replace("tideline-", "").title()+" / "+label, font=font, fill=(231,237,240))
        directory, record = controls[mode]
        with Image.open(assert_file(directory,record["image"])) as im:
            crop = (0,190,1344,731)
            image = im.convert("RGB").crop(crop).resize((panel_width,panel_height),Image.Resampling.LANCZOS)
        montage.paste(image,(x,y+28))
montage.save(args.out/"shore-wash.jpg",quality=93,subsampling=0,optimize=True)
(args.out/"measurements.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
