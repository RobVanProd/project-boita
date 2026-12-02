"""Compare identically registered native emission samples and crop the matching display captures."""

import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

p = argparse.ArgumentParser(description=__doc__)
for name in ("control", "corrected", "output"):
    p.add_argument(name, type=Path)
args = p.parse_args()


def load(root, key):
    return (
        np.frombuffer(
            gzip.decompress((root / (key + ".f16.gz")).read_bytes()), dtype="<f2"
        )
        .reshape(540, 960, 3)
        .astype("float32")
    )


def average(a, mask):
    return np.mean(a[mask], axis=0, dtype="float64").tolist()


for root in (args.control, args.corrected):
    if not (root / "capture.json").exists():
        raise FileNotFoundError(root)
a, b = [
    json.loads((f / "capture.json").read_text()) for f in (args.control, args.corrected)
]
assert a["info"] == b["info"] and len(a["shots"]) == len(b["shots"]) == 4
for sa, sb in zip(a["shots"], b["shots"]):
    assert sa == sb
assert not a["errors"] and not b["errors"]
out = {
    "control": a["bundle"],
    "corrected": b["bundle"],
    "info": a["info"],
    "poses": b["shots"],
    "samples": {},
}
# Half-resolution coordinates. Mask the vehicle area of the registered close shots.
window = np.zeros((540, 960), bool)
window[235:410, 300:690] = True
old, new = load(args.control, "front-night"), load(args.corrected, "front-night")


def channel(a, n):
    return (
        (a[:, :, n] > 0.01)
        & (a[:, :, n] > 3 * a[:, :, (n + 1) % 3])
        & (a[:, :, n] > 3 * a[:, :, (n + 2) % 3])
    )


def add(label, mask, before, after):
    assert np.count_nonzero(mask) > 0
    out["samples"][label] = {
        "pixels": int(np.count_nonzero(mask)),
        "old": average(before, mask),
        "new": average(after, mask),
    }


head = window & channel(old, 1)
indicator = window & channel(old, 2)
add("front headlamp, old G dominant", head, old, new)
add("front indicator, old B dominant", indicator, old, new)
add(
    "previously green region at noon",
    head,
    load(args.control, "front-noon"),
    load(args.corrected, "front-noon"),
)
rearA = load(args.control, "rear-night")
rearB = load(args.corrected, "rear-night")
rear_window = np.zeros_like(window)
rear_window[190:385, 310:660] = True
red = rear_window & channel(rearB, 0)
add("rear red emitters, new R dominant", red, rearA, rearB)
args.output.mkdir(parents=True, exist_ok=True)
(args.output / "measurements.json").write_text(json.dumps(out, indent=2) + "\n")
font_path = Path("C:/Windows/Fonts/segoeui.ttf")
font = (
    ImageFont.truetype(str(font_path), 21)
    if font_path.exists()
    else ImageFont.load_default(size=21)
)
board = Image.new("RGB", (1360, 788), "#192226")
draw = ImageDraw.Draw(board)
for j, (label, root) in enumerate(
    [
        ("Previous light material", args.control),
        ("Authored lamp channels", args.corrected),
    ]
):
    x = j * 680
    draw.text((x + 15, 7), label, font=font, fill="white")
    for i, (pose, box) in enumerate(
        [("front-night", (610, 480, 1370, 905)), ("rear-night", (540, 309, 1420, 795))]
    ):
        im = (
            Image.open(root / (pose + ".png"))
            .convert("RGB")
            .crop(box)
            .resize((680, 370), Image.Resampling.LANCZOS)
        )
        board.paste(im, (x, 41 + i * 373))
board.save(args.output / "van-lamps.jpg", quality=93, subsampling=0)
