"""Summarize independent stationary-world vectors at each camera and temporal sample."""

import argparse
import json
from math import ceil
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("studies", nargs="+", type=Path)
parser.add_argument(
    "--chart", type=Path, help="Chart the native stationary harbor samples"
)
args = parser.parse_args()
result = {}
reference = None
for path in args.studies:
    run = json.loads(path.read_bytes())
    poses = [view["pose"] for view in run["studies"]]
    metadata = {
        key: run["info"][key] for key in ("adapter", "profile", "viewport", "fleet")
    }
    boxes = [
        [[(r["box"], r["pixels"]) for r in frame["rects"]] for frame in view["frames"]]
        for view in run["studies"]
    ]
    registration = (metadata, poses, boxes)
    if reference is None:
        reference = registration
    assert registration == reference
    assert path.parent.name not in result, "Use distinct study folder names"
    assert [pose["name"] for pose in poses] == ["harbor", "station"]
    views = {}
    for view in run["studies"]:
        samples = []
        for frame in view["frames"]:
            rects = frame["rects"]
            samples.append(
                {
                    "jitter": frame["jitterIndex"],
                    "pixelSamples": sum(r["pixels"] for r in rects),
                    "aboveQuarterPixel": sum(r["aboveQuarter"] for r in rects),
                    "aboveHundredthPixel": sum(r["aboveHundredth"] for r in rects),
                    "nonfinite": sum(r["invalid"] for r in rects),
                    "maxPixels": max(r["maxPixels"] for r in rects),
                }
            )
        assert [sample["jitter"] for sample in samples] == list(range(8, 16))
        assert all(sample["nonfinite"] == 0 for sample in samples)
        views[view["pose"]["name"]] = {
            "pose": view["pose"],
            "samples": samples,
            "totalPixelSamples": sum(s["pixelSamples"] for s in samples),
            "totalAboveQuarterPixel": sum(s["aboveQuarterPixel"] for s in samples),
            "totalNonfinite": sum(s["nonfinite"] for s in samples),
        }
    result[path.parent.name] = {"bundle": run["bundle"], "views": views}
args.output.parent.mkdir(exist_ok=True, parents=True)
args.output.write_text(json.dumps(result, indent=2) + "\n")


if args.chart:
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGB", (1050, 400), "white")
    draw = ImageDraw.Draw(image)
    title = ImageFont.load_default(size=25)
    label = ImageFont.load_default(size=15)
    left, top, width, height = 68, 92, 890, 224
    draw.text(
        (left, 15),
        "False motion in a stationary harbor view",
        fill="#172232",
        font=title,
    )
    draw.text(
        (left, 50),
        "Fraction of native motion-vector samples exceeding 0.25 pixel",
        fill="#334155",
        font=label,
    )
    series = {}
    for name, study in result.items():
        data = study["views"]["harbor"]["samples"]
        series[name] = [
            sample["aboveQuarterPixel"] / sample["pixelSamples"] for sample in data
        ]
    upper = max(0.1, ceil(10 * max(max(values) for values in series.values())) / 10)
    for tick in range(round(upper * 10) + 1):
        y = top + height * (1 - tick / (10 * upper))
        draw.line((left, y, left + width, y), fill="#e0e4e8")
        draw.text(
            (left - 8, y), f"{tick * 10}%", anchor="rm", font=label, fill="#334155"
        )
    for i in range(8):
        x = left + i * width / 7
        draw.text(
            (x, top + height + 9), str(8 + i), anchor="mt", font=label, fill="#334155"
        )
    draw.text(
        (left + width, top + height + 27),
        "Temporal sample index",
        anchor="rt",
        font=label,
        fill="#334155",
    )
    names = {
        "control": "Published scene",
        "base": "Published scene",
        "fixed": "Corrected camera projection",
        "fixed-ground": "Correction + shared grass draws",
    }
    xlegend = left
    for index, (name, values) in enumerate(series.items()):
        color = ("#a84724", "#1a5e85", "#317c56")[index % 3]
        points = [
            (left + i * width / 7, top + height * (1 - value / upper))
            for i, value in enumerate(values)
        ]
        draw.line(points, fill=color, width=3)
        for x, y in points:
            if index == 2:
                draw.line((x - 3, y - 3, x + 3, y + 3), fill=color, width=2)
                draw.line((x + 3, y - 3, x - 3, y + 3), fill=color, width=2)
            else:
                draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=color)
        text = names.get(name, name)
        draw.line((xlegend, 376, xlegend + 25, 376), fill=color, width=3)
        draw.text((xlegend + 32, 376), text, anchor="lm", font=label, fill="#172232")
        xlegend += 65 + draw.textlength(text, font=label)
    args.chart.parent.mkdir(parents=True, exist_ok=True)
    image.save(args.chart)
