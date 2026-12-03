"""Score matched native dune-holdout frames and prepare a contact sheet from their pixels."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("control", type=Path)
parser.add_argument("first", type=Path)
parser.add_argument("refined", type=Path, nargs="?")
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
variants = [("Released shore", args.control), ("Rooted vines", args.first)]
if args.refined:
    variants.append(("Refined vines and dune grass", args.refined))


def read_capture(path):
    return json.loads((path / "holdouts.json").read_bytes())


def frame(path, name, expected):
    image_path = path / (name + ".png")
    assert hashlib.sha256(image_path.read_bytes()).hexdigest() == expected
    image = Image.open(image_path).convert("RGB")
    assert image.size == (1920, 1080)
    return image


def state(receipt, pose):
    if pose in receipt["poses"]:
        return receipt["poses"][pose]
    return receipt["standard"][pose]


def matches(camera_a, camera_b):
    for key in ("camera", "projection", "eye", "target", "sky", "exposure", "toneMapping", "outputSpace", "sun", "wind", "wetness"):
        if key in camera_a:
            assert camera_a[key] == camera_b[key], key
    a, b = (view["diagnostics"] for view in (camera_a, camera_b))
    for key in ("preset", "backend", "adapter", "weather", "time", "seed", "quality", "internalResolution", "outputResolution"):
        assert a[key] == b[key], key
    assets = lambda view: [(asset["id"], asset["count"], asset["version"]) for asset in view["assets"] if asset["id"].startswith("city-sample-")]
    assert assets(a) and assets(a) == assets(b)
    assert all(not view["errors"] and not view["geometryErrors"] and not view["assetErrors"] for view in (a, b))


captures = [read_capture(folder) for _, folder in variants]
rows = {}
for pose in ("vine-access-wet", "V2-wet", "coast", "vine-patch-noon", "vine-dune-overhead", "V1-noon"):
    if pose not in captures[0]["poses"] and pose not in captures[0]["standard"]:
        continue
    baseline_state = state(captures[0], pose)
    baseline = np.asarray(frame(variants[0][1], pose, baseline_state["sha256"]), dtype=np.int16)
    region = {}
    for (label, directory), capture in zip(variants[1:], captures[1:], strict=True):
        if pose not in capture["poses"] and pose not in capture["standard"]:
            continue
        variant = state(capture, pose)
        matches(baseline_state, variant)
        compare = np.asarray(frame(directory, pose, variant["sha256"]), dtype=np.int16)
        delta = np.abs(baseline - compare)
        region[label] = {
            "source": variant["diagnostics"]["commit"], "bundle": capture["bundle"], "frameSha256": variant["sha256"],
            "pixelsWithAnyChannelChangeOver4": int(np.count_nonzero(np.any(delta > 4, axis=2))),
            "meanAbsoluteDisplayChange": float(delta.mean()),
            "upperQuarterP99AbsoluteDisplayChange": float(np.quantile(delta[:270], .99)),
        }
    if region:
        rows[pose] = {"priorSha256": baseline_state["sha256"], "registeredCamera": baseline_state.get("camera"),
                      "registeredProjection": baseline_state.get("projection"), "variants": region}

labels = [label for label, _ in variants]
width = 640
sheet = Image.new("RGB", (width * len(variants), 668), '#172123')
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(size=18)
crop = (380, 545, 1020, 820)
for i, ((_, directory), capture) in enumerate(zip(variants, captures, strict=True)):
    current = frame(directory, "vine-access-wet", capture["poses"]["vine-access-wet"]["sha256"])
    x = i * width
    draw.text((x + 12, 9), labels[i], fill="#f2f5ee", font=font)
    sheet.paste(current.resize((width, 360), Image.Resampling.LANCZOS), (x, 33))
    sheet.paste(current.crop(crop), (x, 393))
sheet.save(args.output / "dune-vines-wet.jpg", quality=94)
(args.output / "native-pair.json").write_text(json.dumps({"crop": crop, "views": rows}, indent=2) + "\n", encoding="utf-8")
