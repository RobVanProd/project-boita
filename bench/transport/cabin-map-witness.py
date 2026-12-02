"""Inspect actual near-map depth, normals and tangent-plane residuals at registered skin points."""

import argparse
import gzip
import json
from pathlib import Path
import numpy as np

p = argparse.ArgumentParser()
p.add_argument("native", type=Path)
p.add_argument("output", type=Path)
args = p.parse_args()
c = json.loads((args.native / "capture.json").read_text())["info"]
r = json.loads((args.native / "range.json").read_text())
result = {}
for view in ("V5", "V7"):
    name = f"{view}-cab"
    meta = json.loads((args.native / f"{name}-map.json").read_text())
    if "error" in meta:
        raise ValueError(meta["error"])
    w, h = meta["width"], meta["height"]
    z = np.frombuffer(
        gzip.decompress((args.native / f"{name}-map.f32.gz").read_bytes()), "<f4"
    ).reshape(h, w)
    m = np.array(meta["transform"]).reshape(4, 4).T.copy()
    m[1, :] = -m[1, :]
    m[1, 3] += 1
    m[2, :] *= 2
    m[2, 3] -= 1
    m[0, :] *= w
    m[0, 3] -= 0.5
    m[1, :] *= h
    m[1, 3] -= 0.5
    basis = m[:3, :3]
    nmat = np.linalg.inv(basis).T
    samples = []
    for row, sample in zip(
        [a for a in c["witness"][view] if "cabinSunVisibility" in a],
        r[view]["directSamples"],
        strict=True,
    ):
        if not sample["materialInterior"] or sample["unshadowed"] <= 0.004:
            continue
        pos = np.array(row["world"])
        norm = np.array(sample["worldShadingNormal"])
        norm /= max(np.linalg.norm(norm), 1e-9)
        face = nmat @ row["face"]
        slope = -face[:2] / (face[2] or 1e-12)
        layouts = {}
        for n in (0, 0.0065, 0.065):
            q = m @ np.r_[pos + n * norm, 1]
            q = q[:3] / q[3]
            origin = q[:2]
            loc = np.floor(origin + 0.5).astype(int)
            if not (5 < loc[0] < w - 5 and 5 < loc[1] < h - 5):
                continue
            yy, xx = np.mgrid[-3:4, -3:4]
            cells = np.stack([xx + loc[0], yy + loc[1]], axis=-1)
            plane = q[2] + np.clip((cells - origin) @ slope, -0.0002, 0.0002)
            gap = (plane - z[cells[..., 1], cells[..., 0]]) * (
                meta["far"] - meta["near"]
            )
            layouts[str(n)] = {
                "centerGapMm": round(float(gap[3, 3]) * 1000, 3),
                "maximumGapMm": round(float(np.max(gap)) * 1000, 3),
                "minimumGapMm": round(float(np.min(gap)) * 1000, 3),
                "phase": (origin - loc).tolist(),
                "aroundMm": np.round(gap * 1000, 1).tolist(),
            }
        b = view == "V7" and (row["x"], row["y"]) in ((710, 830), (741, 821))
        if b:
            samples.append(
                {
                    "x": row["x"],
                    "y": row["y"],
                    "faceCos": float(np.dot(row["face"], c["sun"])),
                    "reference": row["cabinSunVisibility"],
                    "samples": layouts,
                }
            )
    result[view] = {"map": meta, "forearmMisses": samples}
args.output.write_text(json.dumps(result, indent=2) + "\n")
