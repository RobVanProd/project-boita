"""Compare scene-linear radiance at depth-matched points on the same gray card."""
import argparse
import csv
import json
from pathlib import Path
from statistics import mean


def read(root, name):
    return json.loads((root / name).read_text(encoding="utf-8"))


parser = argparse.ArgumentParser()
for name in ("previous", "candidate", "output"):
    parser.add_argument(name, type=Path)
args = parser.parse_args()
old, new = [read(p, "diffuse-card.json") for p in (args.previous, args.candidate)]
provenance = [read(p, "capture.json") for p in (args.previous, args.candidate)]
for key in ("center", "normal", "linearAlbedo"):
    if old[key] != new[key]:
        raise ValueError(f"Card changed: {key}")
for key in ("adapter", "resolution", "activeSource"):
    if provenance[0]["info"][key] != provenance[1]["info"][key]:
        raise ValueError(f"Capture changed: {key}")
if provenance[0]["registrationHash"] != provenance[1]["registrationHash"]:
    raise ValueError("Camera registration changed")

rows = []
for a, b in zip(old["samples"], new["samples"], strict=True):
    if (a["x"], a["y"], a["projected"]) != (b["x"], b["y"], b["projected"]):
        raise ValueError("Screen position or reference radiance changed")
    rows.append(dict(b, previous=a["fallback"]))
total = sum(p["projected"] for p in rows)
if len(rows) < 12 or total <= 0:
    raise ValueError("No resolved illuminated surface")
estimate = {
    key: {
        "meanLinearLuminance": mean(p[key] for p in rows),
        "normalizedMeanAbsoluteError": sum(abs(p[key]-p["projected"]) for p in rows) / total,
    } for key in ("previous", "fallback")
}
summary = {
    "samples": len(rows),
    "projectedMean": total / len(rows),
    "estimate": estimate,
    "maxMetalDiffuse": max(abs(p["metal"]) for p in rows),
    "blue128DiffuseFraction": sum(p["packedMetal"] for p in rows) / sum(p["fallback"] for p in rows),
    "card": {k: new[k] for k in ("center", "normal", "linearAlbedo")},
    "captures": provenance,
}
args.output.mkdir(exist_ok=True, parents=True)
with (args.output / "gray-card.csv").open("w", encoding="utf-8", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
(args.output / "gray-card.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
print(json.dumps({k:v for k,v in summary.items() if k not in ("captures", "card")}, indent=2))
