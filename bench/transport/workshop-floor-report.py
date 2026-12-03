"""Assemble a registered native comparison of the service-lot woodland floor."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("baseline", type=Path)
parser.add_argument("trial", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()

names = {
    "V1-noon": ["standard", (410, 420, 555, 540)],
    "V1-wet": ["standard", (610, 135, 790, 256)],
    "workshop-floor-noon": ["poses", (420, 620, 1440, 1000)],
    "workshop-floor-wet": ["poses", (420, 620, 1440, 1000)],
    "workshop-fence-wet": ["poses", (395, 600, 1450, 1000)],
    "V2-noon": ["standard", (801, 603, 1376, 1020)],
    "V4-noon": ["standard", (0, 0, 1920, 1080)],
}
records = [json.loads((directory / "holdouts.json").read_text()) for directory in (args.baseline, args.trial)]
if records[0]["recipe"] != records[1]["recipe"]:
    raise ValueError("Different camera registration")
assets_to_keep = {"workshop-understory"}
views, images = {}, {}
for name, (kind, window) in names.items():
    rows = [r[kind][name] for r in records]
    original, revised = [entry["diagnostics"] for entry in rows]
    registered = ["preset", "seed", "time", "weather", "quality", "internalResolution", "outputResolution", "adapter"]
    if any(original[key] != revised[key] for key in registered):
        raise ValueError(f"Different native capture settings for {name}")
    if any(entry["sourceDirty"] or entry["errors"] or entry["assetErrors"] or entry["geometryErrors"]
           for entry in (original, revised)):
        raise ValueError(f"Unverified production capture for {name}")
    if kind == "poses" and any(rows[0][key] != rows[1][key]
                               for key in ("camera", "projection", "eye", "target", "sky", "exposure", "sun", "wetness", "wind")):
        raise ValueError(f"Different registered camera, light or weather for {name}")
    others = lambda entry: {a["id"]: a for a in entry["assets"] if a["id"] not in assets_to_keep}
    if others(original) != others(revised):
        raise ValueError(f"Existing external asset manifest changed for {name}")
    captures = []
    for directory, row in zip([args.baseline, args.trial], rows, strict=True):
        file = directory / (name + ".png")
        if hashlib.sha256(file.read_bytes()).hexdigest() != row["sha256"]:
            raise ValueError(f"Changed input {file}")
        with Image.open(file) as image:
            if image.size != (1920, 1080):
                raise ValueError(f"Unexpected resolution for {name}")
            captures.append(image.convert("RGB"))
    images[name] = captures
    a, b = (np.asarray(image.crop(window), dtype=float) for image in captures)
    luma = np.array([.2126, .7152, .0722])
    base, trial = a @ luma, b @ luma

    def edges(y):
        return float((np.abs(np.diff(y, axis=0)).mean()+np.abs(np.diff(y, axis=1)).mean())/2)

    views[name] = {
        "region": window,
        "meanAbsDisplayLumaDifference": float(np.abs(base-trial).mean()),
        "meanDisplayLuma": [float(base.mean()), float(trial.mean())],
        "averageDisplayLumaGradient": [edges(base), edges(trial)],
        "draws": [row["diagnostics"]["drawCalls"] for row in rows],
        "triangles": [row["diagnostics"]["triangles"] for row in rows],
        "captures": rows,
        "wholeImageRgbIdentical": bool(np.array_equal(np.asarray(captures[0]), np.asarray(captures[1]))),
    }

args.output.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 19)
label = (233, 238, 241)
for filename, specifications in {
    "overview": [("V1-noon", "Overhead / noon", None), ("V1-wet", "Overhead / wet", None)],
    "at-grade": [("workshop-floor-noon", "Open grove / noon", None), ("workshop-floor-wet", "Open grove / wet", None),
                 ("workshop-fence-wet", "Fence margin / wet", None)],
}.items():
    panelw, panelh, rowh = 750, 422, 457
    sheet = Image.new("RGB", (2*panelw+30, len(specifications)*rowh), (21, 28, 32))
    draw = ImageDraw.Draw(sheet)
    for row, (name, title, box) in enumerate(specifications):
        for col, (image, status) in enumerate(zip(images[name], [ "Previous", "Revised"], strict=True)):
            x, y = 10+col*(panelw+10), row*rowh
            draw.text((x, y+4), f"{title} / {status}", font=font, fill=label)
            source = image if box is None else image.crop(box)
            sheet.paste(source.resize((panelw,panelh), Image.Resampling.LANCZOS), (x, y+30))
    sheet.save(args.output/(filename+".jpg"), quality=92, subsampling=0, optimize=True)
(args.output / "native.json").write_text(json.dumps({"recipe": records[0]["recipe"],
    "engineBundles": [r["bundle"] for r in records], "results": views}, indent=2) + "\n", encoding="utf-8")
