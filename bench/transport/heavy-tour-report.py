"""Display-space registration and focused profiler results for the 44–52 second native replay."""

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


A, B = read(args.control, "pace.json"), read(args.candidate, "pace.json")
for k in ("adapter", "profile", "fov", "viewport", "fleet"):
    assert A["info"][k] == B["info"][k]
result = {
    "control": A["bundle"],
    "candidate": B["bundle"],
    "poses": "44 + frame/30, frames 0..239 of the actual reviewCameraPose path",
    "trials": {},
}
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
for i in (0, 70, 143, 238):
    a = np.asarray(Image.open(args.control / f"pace-{i}.png").convert("RGB")).astype(
        "int16"
    )
    b = np.asarray(Image.open(args.candidate / f"pace-{i}.png").convert("RGB")).astype(
        "int16"
    )
    d = np.abs(a - b)
    result["images"][str(i)] = {
        "meanAbsolute8bit": float(d.mean()),
        "pixelFractionMaxAbove2": float((d.max(-1) > 2).mean()),
        "max8bit": int(d.max()),
    }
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
args.output.write_text(json.dumps(result, indent=2) + "\n")
