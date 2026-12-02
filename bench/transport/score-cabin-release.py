"""Compare the production close sun source with its own street fallback on matched native frames."""

import argparse
import csv
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("native", type=Path)
parser.add_argument("dest", type=Path)
args = parser.parse_args()
args.dest.mkdir(exist_ok=True, parents=True)
cap = json.loads((args.native / "capture.json").read_text())
ranges = json.loads((args.native / "range.json").read_text())
report = {
    k: cap["info"][k]
    for k in ("adapter", "revision", "cameras", "cabinShadow", "sunReference")
}
report["bundle"] = cap["bundle"]
report["method"] = {
    "sun": "posed production shadow-casting meshes, cabin only, 13 solar disk directions",
    "eligible": "registered skin or shirt, 5x5 material interior, unshadowed direct luminance > 0.004",
    "bands": "full street retained for both fixed beauty frames",
    "components": ["skin", "shirt", "dash and gasket"],
    "hash": "SHA-256 of two consecutive identical full-resolution float readbacks after a normal render",
}
report["stability"] = json.loads((args.native / "stability.json").read_text())
report["views"] = {}
raw = []
for view, row in ranges.items():
    near = view in ("V5", "V7")
    if bool(row["weight"]) != near or row["updates"] != near:
        raise ValueError(f"Unexpected close shadow range at {view}")
    if not near and row["fallback"]["peak"] > 1e-6:
        raise ValueError(f"Far direct light changed at {view}")
    if near and row["fallback"]["peak"] < 0.02:
        raise ValueError(f"Close contribution absent at {view}")
    if (
        row["exteriorShadowCasters"] <= 0
        or row["width"] != 1920
        or row["height"] != 1080
    ):
        raise ValueError(f"Unexpected lighting control or resolution at {view}")
    samples = {(p["x"], p["y"]): p for p in row["directSamples"]}
    report["views"][view] = {k: v for k, v in row.items() if k != "directSamples"}
    if not near:
        continue
    timing = json.loads((args.native / f"{view}-timing.json").read_text())
    active = [frame["passMs"] for frame in timing["gpu"]["frames"]]
    report["views"][view]["diagnosticTimingsMs"] = {
        "submissions": timing["cpu"],
        "activePassSums": active,
        "medianSubmission": float(np.median(timing["cpu"])),
        "medianActivePassSum": float(np.median(active)),
    }
    sx, sy, w, h = cap["crops"][view]

    report["views"][view]["regions"] = {}
    for label, group in enumerate(("skin", "shirt")):
        values = []
        for ray in cap["info"]["witness"][view]:
            key = (ray["x"], ray["y"])
            sample = samples.get(key)
            if (
                ray["line"] != label
                or "cabinSunVisibility" not in ray
                or not sample
                or not sample["materialInterior"]
                or sample["unshadowed"] <= 0.004
            ):
                continue
            den = sample["unshadowed"]
            actual, old, new = (
                ray["cabinSunVisibility"],
                sample["cabinOnlyStreet"] / den,
                sample["cabinOnlyClose"] / den,
            )
            values.append((abs(old - actual), abs(new - actual)))
            raw.append(
                (
                    view,
                    group,
                    *key,
                    actual,
                    old,
                    new,
                    den,
                )
            )
        result = {
            "eligiblePoints": len(values),
            "meanAbsoluteSunFractionError": dict(
                zip(
                    ("street", "close"),
                    np.mean(values, axis=0).tolist() if values else [None, None],
                )
            ),
        }
        report["views"][view]["regions"][group] = result
    picture = Image.new("RGB", (w * 2, h + 38), (28, 33, 34))
    draw = ImageDraw.Draw(picture)
    font = ImageFont.load_default(size=21)
    for i, (name, title) in enumerate(
        [
            ("streetImage", "Original street shadows"),
            ("closeImage", "Close cabin shadows"),
        ]
    ):
        img = (
            Image.open(args.native / f"{view}-{name}.png")
            .convert("RGB")
            .crop((sx, sy, sx + w, sy + h))
        )
        picture.paste(img, (i * w, 38))
        draw.text((i * w + 12, 7), title, font=font, fill="white")
    picture.save(args.dest / f"{view}-cabin-close.jpg", quality=95, subsampling=0)
with (args.dest / "release-cabin-witnesses.csv").open("w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(
        [
            "view",
            "material",
            "x",
            "y",
            "raySunFraction",
            "streetSunFraction",
            "closeSunFraction",
            "unshadowedDirectLuminance",
        ]
    )
    writer.writerows(raw)
(args.dest / "release-cabin.json").write_text(json.dumps(report, indent=2) + "\n")
print(
    json.dumps({k: v.get("regions", v["fallback"]) for k, v in report["views"].items()})
)
