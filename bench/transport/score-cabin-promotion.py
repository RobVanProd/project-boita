"""Assemble the release default comparison from the registered native shipments."""

import argparse
from collections import defaultdict
import csv
import gzip
import io
import json
import shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

p = argparse.ArgumentParser()
for name in ("previous", "candidate", "confirmed", "scores", "dest"):
    p.add_argument(name, type=Path)
args = p.parse_args()


def read(folder, name):
    return json.loads((folder / name).read_text())


old = read(args.previous, "range.json")
new = read(args.candidate, "range.json")
oldR = read(args.previous, "exterior-rays.json")
newR = read(args.candidate, "exterior-rays.json")
capture = read(args.candidate, "capture.json")
release = read(args.confirmed, "release.json")
args.dest.mkdir(exist_ok=True, parents=True)
report = {
    "previousBundle": read(args.previous, "capture.json")["bundle"],
    "registeredBundle": capture["bundle"],
    "defaultBundle": release["bundle"],
    "adapter": release["adapter"],
    "views": {},
    "solarAngularRadiusDegrees": 0.266,
    "nearDistanceMetres": [5, 7],
    "firstBlockerDistanceMeters": read(args.scores, "exterior-sun.json")[
        "firstBlockerDistanceMeters"
    ],
}
samples = []
allcohorts = defaultdict(list)
car = defaultdict(list)
hand = {}
for v in ["V5", "V7"]:
    if (
        capture["info"]["cameras"][v]
        != read(args.previous, "capture.json")["info"]["cameras"][v]
    ):
        raise ValueError("Camera mismatch")
    sx, sy, w, h = capture["crops"][v]
    pic = Image.new("RGB", (w * 2, h + 36), (24, 30, 31))
    draw = ImageDraw.Draw(pic)
    font = ImageFont.load_default(size=20)
    for i, (f, title) in enumerate(
        (
            (args.previous / f"{v}-closeImage.png", "Previous close shadows"),
            (args.confirmed / f"{v}.png", "Filtered solar shadows"),
        )
    ):
        pic.paste(
            Image.open(f).convert("RGB").crop((sx, sy, sx + w, sy + h)), (w * i, 36)
        )
        draw.text((w * i + 10, 6), title, font=font, fill="white")
    pic.save(args.dest / f"{v}-previous-current.jpg", quality=94, subsampling=0)
    final = release["views"][v]
    changes = []
    for r, s0, s1, ro, point in zip(
        newR["views"][v],
        old[v]["directSamples"],
        new[v]["directSamples"],
        oldR["views"][v],
        final["samples"],
        strict=True,
    ):
        if any(
            r[k] != ro[k]
            for k in ("x", "y", "cabinMask", "exteriorMask", "line", "grid")
        ):
            raise ValueError("Solar witness mismatch")
        if (point["x"], point["y"]) != (r["x"], r["y"]):
            raise ValueError("Ordinary pixel differs from registered coordinate")
        candidate_delta = abs(point["ordinary"] - point["expected"])
        gn = ("skin", "shirt")[r["line"]]
        eligible = s0["materialInterior"] and s0["unshadowed"] > 0.004
        cohort = "grid" if r["grid"] else "lines"
        if candidate_delta > 1e-6:
            changes.append(
                {
                    "x": r["x"],
                    "y": r["y"],
                    "delta": candidate_delta,
                    "eligible": eligible,
                    "cohort": cohort,
                }
            )
        if eligible:
            if point["open"] <= 0.004:
                raise ValueError(
                    "Default unshadowed denominator leaves registered cohort"
                )
            ref_car = r["cabinMask"].bit_count() / 13
            observed = point["car"] / point["open"]
            cv = [ref_car, s0["cabinOnlyClose"] / s0["unshadowed"], observed]
            car[v + "-" + gn + "-" + cohort].append(cv)
            if r["grid"]:
                car["all-grid"].append(cv)
            if (
                v == "V7"
                and cohort == "lines"
                and (r["x"], r["y"]) in ((710, 830), (741, 821))
            ):
                hand[f"{r['x']},{r['y']}"] = {
                    "reference": ref_car,
                    "previous": cv[1],
                    "filtered": observed,
                }
        if "independentOpen" not in r:
            continue
        if not s0["materialInterior"] or s0["unshadowed"] <= 0.004:
            raise ValueError("Receiver mismatch")
        gn = ("skin", "shirt")[r["line"]]
        ref13 = (r["exteriorMask"] & r["cabinMask"]).bit_count() / 13
        ref65 = r["independentOpen"] / 65
        vals = [
            s0["fullStreet"] / s0["unshadowed"],
            s0["fullClose"] / s0["unshadowed"],
            s1["fineDepthFull"] / s1["unshadowed"],
            point["ordinary"] / point["open"],
        ]
        samples.append([v, gn, r["x"], r["y"], ref13, ref65, *vals])
        for group in ("all", v + "-" + gn):
            allcohorts.setdefault(group, []).append([ref13, ref65, *vals])
    baseline = read(args.previous, v + "-timing.json")
    final = release["views"][v]
    report["views"][v] = {
        "registeredPoints": final["registeredPoints"],
        "maximumDefaultRadianceDifference": final["maximumDifference"],
        "differencesAboveOneMillionth": changes,
        "ordinaryRestoredMaximumDifference": max(
            abs(p["ordinary"] - p["restored"]) for p in final["samples"]
        ),
        "ordinaryRestoredIdenticalField": final["digest"]
        == final["originalAfterRestorationDigest"],
        "timingMs": {
            "previousCpu": float(np.median(baseline["cpu"])),
            "previousActiveGpu": float(
                np.median([g["passMs"] for g in baseline["gpu"]["frames"]])
            ),
            "defaultCpu": float(np.median(final["cpu"])),
            "defaultActiveGpu": float(np.median(final["activeGpu"])),
        },
    }
report["measurement"] = {}
for label, values in allcohorts.items():
    a = np.asarray(values)
    d = {}
    for i, key in enumerate(("street", "previous", "selectedCandidate", "filtered")):
        e13 = np.abs(a[:, i + 2] - a[:, 0])
        e65 = np.abs(a[:, i + 2] - a[:, 1])
        d[key] = {
            "error13": float(e13.mean()),
            "error65": float(e65.mean()),
            "p95Error65": float(np.percentile(e65, 95)),
        }
    report["measurement"][label] = {"points": len(a), "sources": d}
report["matchedAllRawPointsWithinOneMillionth"] = release["matchesEveryRawSample"]
report["carOnly"] = {}
for label, observations in car.items():
    exact, previous, confirmed = np.asarray(observations).T
    report["carOnly"][label] = {
        "points": len(exact),
        "previousMAE": np.abs(previous - exact).mean().item(),
        "filteredMAE": np.abs(confirmed - exact).mean().item(),
        "falseFullyBlocked": int(np.sum((exact > 0.95) & (confirmed < 0.05))),
        "falseFullyOpen": int(np.sum((exact < 0.05) & (confirmed > 0.95))),
    }
report["originalBlockedHandPoints"] = hand
grid = report["measurement"]["all"]
g = grid["sources"]
isolated = report["carOnly"]
report["checks"] = {
    "farFieldsEqual": all(
        release["views"][v]["matchesRegisteredFarDigest"] for v in ("V1", "V2")
    ),
    "fullStreet": grid["points"] == 418
    and all(g["filtered"][k] < g["street"][k] for k in ("error13", "error65")),
    "isolatedGrid": isolated["all-grid"]["points"] == 418
    and isolated["all-grid"]["filteredMAE"] < isolated["all-grid"]["previousMAE"],
    "allLocalRegions": all(
        x["filteredMAE"] <= x["previousMAE"] + 0.01 for x in isolated.values()
    ),
    "blockedHandRecovery": len(hand) == 2
    and min(h["filtered"] for h in hand.values()) <= 0.05,
}
(args.dest / "summary.json").write_text(json.dumps(report, indent=2) + "\n")

buf = io.StringIO(newline="")
writer = csv.writer(buf)
writer.writerow(
    [
        "view",
        "material",
        "x",
        "y",
        "solar13",
        "solar65",
        "wide",
        "previous",
        "controlledCandidate",
        "release",
    ]
)
writer.writerows(samples)
(args.dest / "solar-witnesses.csv.gz").write_bytes(
    gzip.compress(buf.getvalue().encode(), mtime=0)
)
for f in (
    "depth-bias-controls.json",
    "exterior-sun.json",
    "edges.json",
    "cabin-replay.mp4",
    "cabin-replay.json",
):
    shutil.copyfile(args.scores / f, args.dest / f)
shutil.copyfile(args.confirmed / "release.json", args.dest / "release.json")
shutil.copyfile(args.confirmed / "edges.json", args.dest / "ordinary-edges.json")
print(
    json.dumps(
        {
            "fullStreet": grid,
            "isolated": isolated["all-grid"],
            "hand": hand,
            "checks": report["checks"],
        },
        indent=2,
    )
)
if not all(report["checks"].values()):
    raise SystemExit("Ordinary default failed a registered physical or distance check")
