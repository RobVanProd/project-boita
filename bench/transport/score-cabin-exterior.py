"""Compare registered full-street shadows to the current posed sun-ray corridor."""

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("native", type=Path)
parser.add_argument("dest", type=Path)
args = parser.parse_args()
source = json.loads((args.native / "exterior-rays.json").read_text())
ranges = json.loads((args.native / "range.json").read_text())
rows = []
results = defaultdict(list)
cohorts = source.pop("views")
for view, points in cohorts.items():
    for ray, sample in zip(points, ranges[view]["directSamples"], strict=True):
        if (ray["x"], ray["y"]) != (sample["x"], sample["y"]):
            raise ValueError("Mismatched world ray and framebuffer point")
        if not sample["materialInterior"] or sample["unshadowed"] <= 0.004:
            continue
        group = ("skin", "shirt")[ray["line"]]
        cohort = "grid" if ray["grid"] else "lines"
        expected = (ray["exteriorMask"] & ray["cabinMask"]).bit_count() / 13
        for name in (
            "fullStreet",
            "fullClose",
            "fineNormalFull",
            "fineDepthFull",
            "smallDepthFull",
            "zeroDepthFull",
        ):
            value = sample[name] / sample["unshadowed"]
            rows.append(
                [
                    view,
                    group,
                    cohort,
                    ray["x"],
                    ray["y"],
                    name,
                    ray["exteriorMask"],
                    ray["cabinMask"],
                    expected,
                    value,
                ]
            )
            results[(view, group, cohort, name)].append((expected, value))
            if ray["grid"]:
                results[("all", "both", "grid", name)].append((expected, value))
# Use a separately rotated solar disk to check convergence of the primary 13 rays.
if source.get("independentDirections", 0):
    count = source["independentDirections"]
    compare = defaultdict(list)
    for view, points in cohorts.items():
        for ray, sample in zip(points, ranges[view]["directSamples"], strict=True):
            if "independentOpen" not in ray:
                continue
            ideal = ray["independentOpen"] / count
            previous = (ray["exteriorMask"] & ray["cabinMask"]).bit_count() / 13
            for key in ("fullStreet", "fullClose", "fineDepthFull"):
                compare[key].append(
                    (ideal, previous, sample[key] / sample["unshadowed"])
                )
    source["angularConvergence"] = {}
    for key, values in compare.items():
        ideal, previous, gpu = np.asarray(values).T
        source["angularConvergence"][key] = {
            "points": len(ideal),
            "meanAbsoluteOracleDifference": float(abs(ideal - previous).mean()),
            "error13": float(abs(gpu - previous).mean()),
            "error65": float(abs(gpu - ideal).mean()),
            "p95Error65": float(np.percentile(abs(gpu - ideal), 95)),
        }
source["cohorts"] = {}
for (view, group, cohort, name), pairs in results.items():
    expected, observed = np.array(pairs).T
    source["cohorts"].setdefault(f"{view}-{group}-{cohort}", {})[name] = {
        "points": len(pairs),
        "meanReference": float(expected.mean()),
        "meanRendered": float(observed.mean()),
        "meanAbsoluteError": float(np.abs(expected - observed).mean()),
        "blocked": int(np.sum(expected < 0.05)),
        "open": int(np.sum(expected > 0.95)),
    }
out = args.dest
out.mkdir(parents=True, exist_ok=True)
with (out / "exterior-sun-witnesses.csv").open("w", newline="") as file:
    writer = csv.writer(file)
    writer.writerow(
        [
            "view",
            "material",
            "cohort",
            "x",
            "y",
            "source",
            "exteriorMask",
            "cabinMask",
            "tracedVisibility",
            "renderedVisibility",
        ]
    )
    writer.writerows(rows)
(out / "exterior-sun.json").write_text(json.dumps(source, indent=2) + "\n")
print("first hits", source["blockedDirectionsByFirstSurface"])
for k, v in source["cohorts"].items():
    print(
        k,
        v["fullClose"]["points"],
        [round(entry["meanAbsoluteError"], 3) for entry in v.values()],
    )

# Identical full-street conditions; compare the shipping map with the depth control.
sheet = Image.new("RGB", (1360, 1018), (25, 30, 31))
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(size=18)
for y, (view, box) in enumerate(
    [("V5", (350, 570, 1030, 1050)), ("V7", (620, 390, 1300, 870))]
):
    for x, (tag, title) in enumerate(
        [
            ("closeImage", "Same filter with 65 mm normal offset"),
            ("fineDepth", "6.5 mm normal and one-tenth depth bias"),
        ]
    ):
        im = Image.open(args.native / f"{view}-{tag}.png").convert("RGB").crop(box)
        draw.text(
            (x * 680 + 9, y * 509 + 4), f"{view}  {title}", font=font, fill="white"
        )
        sheet.paste(im, (x * 680, y * 509 + 29))
sheet.save(out / "exterior-cabin-controls.jpg", quality=93, subsampling=0)
