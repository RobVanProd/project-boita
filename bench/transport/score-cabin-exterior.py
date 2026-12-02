"""Compare registered full-street shadows to the current posed sun-ray corridor."""

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
import numpy as np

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
