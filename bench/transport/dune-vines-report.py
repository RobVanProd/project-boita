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
parser.add_argument("--refined-daylight", type=Path)
args = parser.parse_args()
if args.refined_daylight and not args.refined:
    parser.error("Supply the refined wet capture before adding the separate daylight capture")
args.output.mkdir(parents=True, exist_ok=True)
variants = [("Earlier release", [args.control]), ("First vine study", [args.first])]
if args.refined:
    folders = [args.refined]
    if args.refined_daylight:
        folders.append(args.refined_daylight)
    variants.append(("Refined, with rebaked lighting" if args.refined_daylight else "Refined vines and dune grass", folders))


def read_capture(path):
    receipt = json.loads((path / "holdouts.json").read_bytes())
    return {name: (path, receipt["bundle"], state)
            for group in (receipt["poses"], receipt["standard"]) for name, state in group.items()}


def read_variant(folders):
    frames = {}
    for folder in folders:
        captured = read_capture(folder)
        assert not (frames.keys() & captured.keys()), "Variant contains duplicate registered views"
        frames.update(captured)
    assert len({bundle for _, bundle, _ in frames.values()}) == 1, "Variant mixes different builds"
    return frames


def frame(path, name, expected):
    image_path = path / (name + ".png")
    assert hashlib.sha256(image_path.read_bytes()).hexdigest() == expected
    image = Image.open(image_path).convert("RGB")
    assert image.size == (1920, 1080)
    return image


def matches(camera_a, camera_b):
    for key in ("camera", "projection", "eye", "target", "sky", "exposure", "toneMapping", "outputSpace", "sun", "wind", "wetness"):
        if key in camera_a:
            assert camera_a[key] == camera_b[key], key
    a, b = (view["diagnostics"] for view in (camera_a, camera_b))
    for key in ("preset", "backend", "adapter", "weather", "time", "frozen", "seed", "quality", "internalResolution", "outputResolution", "fleetDetail"):
        assert a[key] == b[key], key
    assets = lambda view: [(asset["id"], asset["count"], asset["version"]) for asset in view["assets"] if asset["id"].startswith("city-sample-")]
    assert assets(a) and assets(a) == assets(b)
    assert all(not view["errors"] and not view["geometryErrors"] and not view["assetErrors"] for view in (a, b))


captures = [read_variant(folders) for _, folders in variants]
rows = {}
for pose in ("vine-access-wet", "V2-wet", "coast", "vine-patch-noon", "vine-dune-overhead", "V1-noon"):
    if pose not in captures[0]:
        continue
    baseline_dir, baseline_bundle, baseline_state = captures[0][pose]
    baseline = np.asarray(frame(baseline_dir, pose, baseline_state["sha256"]), dtype=np.int16)
    region = {}
    for (label, _), capture in zip(variants[1:], captures[1:], strict=True):
        if pose not in capture:
            continue
        directory, bundle, variant = capture[pose]
        matches(baseline_state, variant)
        compare = np.asarray(frame(directory, pose, variant["sha256"]), dtype=np.int16)
        delta = np.abs(baseline - compare)
        a, b = baseline_state["diagnostics"], variant["diagnostics"]
        region[label] = {
            "source": b["commit"], "bundle": bundle, "frameSha256": variant["sha256"],
            "drawCalls": {"earlier": a["drawCalls"], "candidate": b["drawCalls"]},
            "triangles": {"earlier": a["triangles"], "candidate": b["triangles"]},
            "pixelsWithAnyChannelChangeOver4": int(np.count_nonzero(np.any(delta > 4, axis=2))),
            "meanAbsoluteDisplayChange": float(delta.mean()),
            "upperQuarterP99AbsoluteDisplayChange": float(np.quantile(delta[:270], .99)),
        }
    if region:
        rows[pose] = {"earlierBundle": baseline_bundle, "priorSha256": baseline_state["sha256"], "registeredCamera": baseline_state.get("camera"),
                      "registeredProjection": baseline_state.get("projection"), "variants": region}

labels = [label for label, _ in variants]
width = 640
sheet = Image.new("RGB", (width * len(variants), 668), '#172123')
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(size=18)
crop = (380, 545, 1020, 820)
for i, capture in enumerate(captures):
    directory, _, view = capture["vine-access-wet"]
    current = frame(directory, "vine-access-wet", view["sha256"])
    x = i * width
    draw.text((x + 12, 9), labels[i], fill="#f2f5ee", font=font)
    sheet.paste(current.resize((width, 360), Image.Resampling.LANCZOS), (x, 33))
    sheet.paste(current.crop(crop), (x, 393))
sheet.save(args.output / "dune-vines-wet.jpg", quality=94)
(args.output / "native-pair.json").write_text(json.dumps({"crop": crop, "views": rows}, indent=2) + "\n", encoding="utf-8")

if args.refined_daylight:
    daylight = [("vine-patch-noon", "At the dune grass"), ("vine-dune-overhead", "Above the boardwalk"), ("V1-noon", "Along the coast")]
    row_height = 390
    sheet = Image.new("RGB", (width * 2, row_height * len(daylight)), '#172123')
    draw = ImageDraw.Draw(sheet)
    for row, (pose, title) in enumerate(daylight):
        for column, (label, capture) in enumerate(((labels[0], captures[0]), (labels[-1], captures[-1]))):
            directory, _, view = capture[pose]
            current = frame(directory, pose, view["sha256"])
            x, y = column * width, row * row_height
            draw.text((x + 12, y + 8), f"{label} / {title}", fill="#f2f5ee", font=font)
            sheet.paste(current.resize((width, 360), Image.Resampling.LANCZOS), (x, y + 30))
    sheet.save(args.output / "dune-vines-noon.jpg", quality=94)
