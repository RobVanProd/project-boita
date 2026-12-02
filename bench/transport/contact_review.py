"""Display matched production resolves and score the two geometry-supported contact regions."""

import argparse, json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from compare import raw_file, statistics
from exr import read_exr, layer_rgb
from review import display, WEATHERS

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("root", type=Path)
args = p.parse_args()
root = args.root
target = root / "combined-scores"
target.mkdir(exist_ok=True)
board = Image.new("RGB", (1200, 392), (20, 24, 25))
labels = ImageDraw.Draw(board)
data = {}
for j, (weather, box, caption) in enumerate(
    [
        ("noon", (41, 51, 236, 118), "Workshop siding"),
        ("wet", (11, 125, 218, 180), "Wet road under the pickup"),
    ]
):
    raw = [
        read_exr(root / "joined-reference" / weather / str(seed) / "reference.exr") for seed in (17, 83)
    ]
    physical = np.mean([layer_rgb(v, "Combined") for v in raw], axis=0)
    previous = raw_file(root / "resolved" / weather / "beauty-traa.f32", 320, 180)
    fresh = root / "combined-resolved" / weather
    meta = json.loads((fresh / "temporal.json").read_text())
    if not meta.get("protocol", "").startswith("fresh"):
        raise ValueError("Fresh production camera required")
    current = raw_file(fresh / "beauty-traa.f32", 320, 180)
    if weather == "noon":
        ids = raw[0]["transport.Material Index.X"]
        mat = next(
            m["id"] + 1
            for m in json.loads((root / "joined-runtime/noon/scene.json").read_text())["materials"]
            if m["name"] == "workshop-exposed-clapboard"
        )
        part = ids == mat
        mask = part.copy()
        for axis in (0, 1):
            for d in (-1, 1):
                mask &= np.roll(part, d, axis=axis)
        regions = {"wall": mask}
    else:
        with np.load(root / "shadow-audit/wet.npz") as masks:
            regions = {name: masks[name] for name in ["under-truck", "unoccluded-road"]}
    data[weather] = {
        label: {
            key: statistics(rgb, physical, mask)
            for key, rgb in [("previous", previous), ("current", current)]
        }
        for label, mask in regions.items()
    }
    left, top, right, bottom = box
    for i, (rgb, name) in enumerate(
        [(previous, "Previous resolve"), (current, "Combined resolve"), (physical, "Cycles")]
    ):
        src = display(rgb, WEATHERS[weather])[top:bottom, left:right]
        img = Image.fromarray((255 * src).clip(0, 255).astype("uint8"))
        width, height = 390, round(img.height * 390 / img.width)
        board.paste(img.resize((width, height), Image.Resampling.NEAREST), (400 * i, 196 * j + 38))
        labels.text((400 * i + 6, 196 * j + 10), caption + " / " + name, fill=(232, 234, 232))
board.save(target / "contact-detail.png")
(target / "resolved-contacts.json").write_text(json.dumps(data, indent=2))
for weather, areas in data.items():
    for name, values in areas.items():
        print(
            weather,
            name,
            round(values["previous"]["relativeRMSE"] * 100, 2),
            round(values["current"]["relativeRMSE"] * 100, 2),
        )
