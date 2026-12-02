"""Score pre-registered canopy-free cabin geometry for all receiver offsets."""

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument("native", type=Path)
parser.add_argument("dest", type=Path)
parser.add_argument("--depth-bias", action="store_true")
args = parser.parse_args()
args.dest.mkdir(exist_ok=True, parents=True)
cap = json.loads((args.native / "capture.json").read_text())
ranges = json.loads((args.native / "range.json").read_text())
inputs = (
    ("cabinOnlyClose", "fineNormal", "fineDepth", "smallDepth", "zeroDepth")
    if args.depth_bias
    else ("cabinOnlyClose", "quarterBias", "tenthBias")
)
study = "depth-bias" if args.depth_bias else "bias"
target_pixels = {(710, 830), (741, 821)}
collected = defaultdict(list)
rows = []
for view in ("V5", "V7"):
    samples = ranges[view]["directSamples"]
    rays = [r for r in cap["info"]["witness"][view] if "cabinSunVisibility" in r]
    for ray, sample in zip(rays, samples, strict=True):
        x, y = ray["x"], ray["y"]
        if (x, y) != (sample["x"], sample["y"]):
            raise ValueError("Ray and radiance coordinates differ")
        if not sample["materialInterior"] or sample["unshadowed"] <= 0.004:
            continue
        group = ("skin", "shirt")[ray["line"]]
        cohort = "grid" if ray["grid"] else "lines"
        expected = ray["cabinSunVisibility"]
        for mode in inputs:
            observed = sample[mode] / sample["unshadowed"]
            value = (expected, observed)
            collected[view, group, cohort, mode].append(value)
            if ray["grid"]:
                collected["all", "both", "grid", mode].append(value)
            if (x, y) in target_pixels and view == "V7" and cohort == "lines":
                collected["V7", "forearm", "twoMisses", mode].append(value)
            rows.append([view, group, cohort, x, y, mode, expected, observed])
report = {
    "bundle": cap["bundle"],
    "sunReference": cap["info"]["sunReference"],
    "stability": json.loads((args.native / "stability.json").read_text()),
    "cohorts": {},
}
for (view, group, cohort, mode), observations in collected.items():
    actual, seen = np.asarray(observations).T
    report["cohorts"].setdefault(f"{view}-{group}-{cohort}", {})[mode] = {
        "points": len(actual),
        "meanAbsoluteError": float(np.abs(actual - seen).mean()),
        "blockedByRays": int(np.sum(actual < 0.05)),
        "openByRays": int(np.sum(actual > 0.95)),
        "falseOpen": int(np.sum((actual < 0.05) & (seen > 0.95))),
        "falseBlocked": int(np.sum((actual > 0.95) & (seen < 0.05))),
    }
with (args.dest / f"{study}-witnesses.csv").open("w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(
        [
            "view",
            "material",
            "cohort",
            "x",
            "y",
            "offset",
            "solarDiskVisibility",
            "runtimeVisibility",
        ]
    )
    writer.writerows(rows)
(args.dest / f"{study}-controls.json").write_text(json.dumps(report, indent=2) + "\n")
for key, result in report["cohorts"].items():
    print(
        key,
        result[inputs[0]]["points"],
        [round(r["meanAbsoluteError"], 5) for r in result.values()],
        [r["falseOpen"] for r in result.values()],
        [r["falseBlocked"] for r in result.values()],
    )
