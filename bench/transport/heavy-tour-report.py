"""Display-space registration and focused profiler results for an eight-second native replay."""

import argparse
from collections import Counter
import json
import math
from pathlib import Path
from statistics import median
import numpy as np
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("control", type=Path)
parser.add_argument("candidate", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
args.output.parent.mkdir(parents=True, exist_ok=True)


def read(root, name):
    return json.loads((root / name).read_text())


def quantile(x, q):
    return sorted(x)[math.ceil(len(x) * q) - 1]


def stats(v):
    return {
        k: quantile(v, q)
        for k, q in [("median", 0.5), ("p95", 0.95), ("p99", 0.99), ("max", 1)]
    }


receipts = [root / "pace.json" for root in (args.control, args.candidate)]
assert receipts[0].exists() == receipts[1].exists()
mode = "pace" if receipts[0].exists() else "trace"
A, B = read(args.control, mode + ".json"), read(args.candidate, mode + ".json")
for k in ("adapter", "profile", "fov", "viewport", "fleet"):
    assert A["info"][k] == B["info"][k]
start = A.get("startSeconds", 44)
assert start == B.get("startSeconds", 44)
result = {
    "control": A["bundle"],
    "candidate": B["bundle"],
    "poses": f"{start} + frame/30, frames 0..239 of the actual reviewCameraPose path",
    "trials": {},
}
if all("groundCells" in item["info"] for item in (A, B)):
    before, after = (item["info"]["groundCells"] for item in (A, B))
    result["groundTransforms"] = {
        "controlCells": len(before),
        "candidateCells": len(after),
        "controlInstances": sum(cell["count"] for cell in before),
        "candidateInstances": sum(cell["count"] for cell in after),
        "sameCellCountsAndMatrixHashes": before == after,
    }
if mode == "pace":
    for k, d in [("control", A), ("candidate", B)]:
        result["trials"][k] = []
        for rep in range(2):
            rows = [v for v in d["raw"] if v["rep"] == rep]
            x = [v["interval"] for v in rows if v["interval"] is not None]
            result["trials"][k].append(
                {
                    "count": len(x),
                    "fps": 1000 * len(x) / sum(x),
                    "intervalMs": stats(x),
                    "cpuSubmitMs": stats([v["submit"] for v in rows]),
                    "cpuUpdateMs": stats([v["update"] for v in rows]),
                }
            )
result["images"] = {}
witnesses = [0, 70, 143, 238] if (args.control / f"{mode}-0.png").exists() else []
if (args.control / f"{mode}-station-44.png").exists():
    witnesses.extend(["station-44", "station-119"])
for i in witnesses:
    a = np.asarray(Image.open(args.control / f"{mode}-{i}.png").convert("RGB")).astype(
        "int16"
    )
    b = np.asarray(
        Image.open(args.candidate / f"{mode}-{i}.png").convert("RGB")
    ).astype("int16")
    d = np.abs(a - b)
    result["images"][str(i)] = {
        "meanAbsolute8bit": float(d.mean()),
        "pixelFractionMaxAbove2": float((d.max(-1) > 2).mean()),
        "max8bit": int(d.max()),
    }
bands = sorted(p.name for p in args.control.glob("mrt-*.f16"))
assert bands == sorted(p.name for p in args.candidate.glob("mrt-*.f16"))
if bands:
    assert len(bands) == 24
    result["mrtBands"] = {}
    for channel in ("normal", "velocity", "transport"):
        errors = []
        invalid = [0, 0]
        inconsistent = 0
        for filename in bands:
            if f"-{channel}-" not in filename:
                continue
            old, new = [
                np.fromfile(root / filename, dtype="<f2")
                .astype("float32")
                .reshape(32, 1920, 4)
                for root in (args.control, args.candidate)
            ]
            old_finite, new_finite = np.isfinite(old), np.isfinite(new)
            invalid[0] += int((~old_finite).sum())
            invalid[1] += int((~new_finite).sum())
            inconsistent += int(np.count_nonzero(old_finite != new_finite))
            delta = np.zeros_like(old)
            np.subtract(old, new, where=old_finite & new_finite, out=delta)
            errors.append(np.abs(delta).reshape(-1, 4))
        combined = np.concatenate(errors)
        item = {
            "pixels": len(combined),
            "nonfiniteChannelsControlCandidate": invalid,
            "changedFiniteMasks": inconsistent,
            "changedPixels": int(np.any(combined != 0, axis=1).sum()),
            "meanAbsolutePerChannel": combined.mean(axis=0).tolist(),
            "maxAbsolutePerChannel": combined.max(axis=0).tolist(),
        }
        if channel == "velocity":
            screen_px = np.linalg.norm(combined[:, :2] * [960, 540], axis=1)
            item.update(
                pixelsAboveQuarterPixel=int((screen_px > 0.25).sum()),
                maximumVelocityErrorPixels=float(screen_px.max()),
            )
        result["mrtBands"][channel] = item
for name, root in [("control", args.control), ("candidate", args.candidate)]:
    if not (root / "trace.json").exists():
        continue
    d = read(root, "trace.json")
    gpu = [f for g in d["gpu"] for f in g["frames"]]
    groups = {}
    for rec in d["scopes"]:
        for passfamily, counter in rec.items():
            g = groups.setdefault(passfamily, Counter())
            g.update(counter)
    result[name + "Trace"] = {
        "gpuActiveMs": stats([f["passMs"] for f in gpu]),
        "gpuSpanMs": stats([f["gpuSpanMs"] for f in gpu]),
        "timedFrames": len(gpu),
        "cpuStageMeansInclusive": {
            k: v / len(d["scopes"]) for k, v in d["stages"].items()
        },
        "nativePassFamilyMeans": {
            k: {
                counter: round(v / len(d["scopes"]), 1) for counter, v in g.items() if v
            }
            for k, g in groups.items()
        },
    }
if all((root / "trace.json").exists() for root in (args.control, args.candidate)):
    traces = [
        read(root, "trace.json")["audit"] for root in (args.control, args.candidate)
    ]
    if all("shadowFrames" in trace for trace in traces):
        names = (
            "namedShadowSources"
            if all("namedShadowSources" in trace for trace in traces)
            else "shadowNames"
        )
        checked = 0
        reordered = 0
        mismatches = 0
        unresolved = 0
        for first, second in zip(
            *(trace["shadowFrames"] for trace in traces), strict=True
        ):
            for cascade in sorted(first.keys() | second.keys()):
                calls = [
                    [tuple(trace[names][i]) for i in frame.get(cascade, [])]
                    for trace, frame in zip(traces, (first, second))
                ]
                checked += len(calls[0])
                unresolved += sum(
                    path is None for draws in calls for path, signature in draws
                )
                if calls[0] != calls[1]:
                    reordered += 1
                if Counter(calls[0]) != Counter(calls[1]):
                    mismatches += 1
        result["shadowDrawComparison"] = {
            "registeredControlDraws": checked,
            "frameCascadeOrderDifferences": reordered,
            "frameCascadeMembershipDifferences": mismatches,
            "unresolvedSourceDrawsAcrossBothTraces": unresolved,
        }
    if all("groundFrames" in trace for trace in traces):
        matched, changed, unresolved = 0, 0, 0
        for first, second in zip(
            *(trace["groundFrames"] for trace in traces), strict=True
        ):
            draws = []
            for trace, frame in zip(traces, (first, second)):
                calls = []
                for source, *draw in frame:
                    if source < 0:
                        unresolved += 1
                    calls.append(
                        (trace["groundNames"][source] if source >= 0 else None, *draw)
                    )
                draws.append(Counter(calls))
            matched += sum((draws[0] & draws[1]).values())
            changed += draws[0] != draws[1]
        result["groundDrawComparison"] = {
            "matchedSourceCellDraws": matched,
            "registeredFramesWithAnyChangedCellOrInstanceCount": changed,
            "unresolvedNativeRangesAcrossBothTraces": unresolved,
        }
args.output.write_text(json.dumps(result, indent=2) + "\n")
