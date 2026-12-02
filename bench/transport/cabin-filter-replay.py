"""Replay frozen close sunlight from its native GPU depth and registered receiver samples."""

import argparse
import gzip
import json
from pathlib import Path
import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument("native", type=Path)
parser.add_argument("dest", type=Path)
args = parser.parse_args()
cap = json.loads((args.native / "capture.json").read_text())["info"]
fields = json.loads((args.native / "range.json").read_text())
exterior = json.loads((args.native / "exterior-rays.json").read_text())
report = {}
for view in ("V5", "V7"):
    rays = [r for r in cap["witness"][view] if "cabinSunVisibility" in r]
    samples = fields[view]["directSamples"]
    for condition in ("cab", "street"):
        prefix = f"{view}-{condition}-map"
        m = json.loads((args.native / f"{prefix}.json").read_text())
        w, h = m["width"], m["height"]
        depth = np.frombuffer(
            gzip.decompress((args.native / f"{prefix}.f32.gz").read_bytes()), "<f4"
        ).reshape(h, w)
        transform = np.asarray(m["transform"]).reshape(4, 4).T.copy()
        transform[1, :] *= -1
        transform[1, 3] += 1
        transform[2, :] *= 2
        transform[2, 3] -= 1
        transform[0, :] *= w
        transform[0, 3] -= 0.5
        transform[1, :] *= h
        transform[1, 3] -= 0.5
        rng = m["far"] - m["near"]
        normals = np.array([s["worldShadingNormal"] for s in samples])
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-6)
        pos = np.array([r["world"] for r in rays])
        face = np.array([r["face"] for r in rays])
        ns = face @ np.linalg.inv(transform[:3, :3])
        slope = -ns[:, :2] / np.where(abs(ns[:, 2:]) > 1e-12, ns[:, 2:], 1e-12)
        q = np.c_[pos + 0.0065 * normals, np.ones(len(pos))] @ transform.T
        uv = q[:, :2]
        z = q[:, 2] - 0.000012

        def residual(cell):
            xy = np.floor(cell + 0.5).astype(int)
            sample = depth[np.clip(xy[:, 1], 0, h - 1), np.clip(xy[:, 0], 0, w - 1)]
            actual = z + np.clip(((xy - uv) * slope).sum(axis=1), -0.0002, 0.0002)
            return (actual - sample) * rng

        def disk(n):
            a = np.arange(n)
            r = np.sqrt((a + 0.5) / n)
            t = a * 2.39996323
            return np.stack((r * np.cos(t), r * np.sin(t)), axis=1)

        center = residual(uv)
        gs = np.array(
            [
                residual(uv + step)
                for step in [
                    [0, 0],
                    [-2, 0],
                    [2, 0],
                    [0, -2],
                    [0, 2],
                    [-4, -4],
                    [-4, 4],
                    [4, -4],
                    [4, 4],
                ]
            ]
        )
        weight = gs > 0.001
        distance = np.where(
            (center > 0.001) & (center < 0.18),
            center,
            (np.clip(gs, 0, 20) * weight).sum(axis=0)
            / np.maximum(weight.sum(axis=0), 1),
        )
        radius = np.minimum(12, distance * np.tan(np.deg2rad(0.266)) / m["texelMetres"])
        nearest = (
            (center <= 0).astype(float)
            + sum(
                (residual(uv + radius[:, None] * point) <= 0).astype(float)
                for point in disk(12)
            )
        ) / 13
        anchor = np.floor(uv)
        phase = uv - anchor
        counts = np.zeros(len(uv))
        lengths = np.zeros(len(uv))
        contact = np.zeros(len(uv))
        for ox, oy in ((0, 0), (-4, -4), (-4, 4), (4, -4), (4, 4)):
            for y in range(2):
                for x in range(2):
                    c = anchor + [ox + x, oy + y]
                    g = residual(c)
                    weight = (phase[:, 0] if x else 1 - phase[:, 0]) * (
                        phase[:, 1] if y else 1 - phase[:, 1]
                    )
                    t = np.clip((g - 0.18) / (0.3 - 0.18), 0, 1)
                    far = t * t * (3 - 2 * t) * weight
                    counts += far
                    lengths += np.clip(g, 0, 20) * far
                    if not (ox or oy):
                        contact += weight * ((g > 0) & (g < 0.18))
        local = np.where(
            ((face @ cap["sun"]) < 0) & (center > 0) & (center < 0.18), 1, contact
        )
        radius = np.minimum(
            12,
            lengths
            / np.maximum(counts, 0.001)
            * np.tan(np.deg2rad(0.266))
            / m["texelMetres"],
        )
        clear = np.zeros(len(uv))
        for point in disk(32):
            delta = radius[:, None] * point
            xy = uv + delta
            at = np.floor(xy).astype(int)
            phase = xy - at
            cmp = z + np.clip((delta * slope).sum(axis=1), -0.0002, 0.0002) - 0.18 / rng
            for y in range(2):
                for x in range(2):
                    value = depth[
                        np.clip(at[:, 1] + y, 0, h - 1), np.clip(at[:, 0] + x, 0, w - 1)
                    ]
                    clear += (
                        (phase[:, 0] if x else 1 - phase[:, 0])
                        * (phase[:, 1] if y else 1 - phase[:, 1])
                        * (value >= cmp)
                    )
        filtered = clear * (1 - local) / 32
        key = "fineDepth" if condition == "cab" else "fineDepthFull"
        gpu = np.array([s[key] / max(s["unshadowed"], 1e-9) for s in samples])
        oracle = (
            np.array([r["cabinSunVisibility"] for r in rays])
            if condition == "cab"
            else np.array(
                [
                    (r["exteriorMask"] & r["cabinMask"]).bit_count() / 13
                    for r in exterior["views"][view]
                ]
            )
        )
        ok = np.array(
            [
                s["materialInterior"] and s["unshadowed"] > 0.004 and r["grid"]
                for r, s in zip(rays, samples)
            ]
        )
        report[f"{view}-{condition}"] = {
            "points": int(ok.sum()),
            "nativeNearestReplayMeanError": float(abs(nearest[ok] - gpu[ok]).mean()),
            "nativeNearestReplayP95Error": float(
                np.percentile(abs(nearest[ok] - gpu[ok]), 95)
            ),
            "nearestAgainstRays": float(abs(nearest[ok] - oracle[ok]).mean()),
            "filteredAgainstRays": float(abs(filtered[ok] - oracle[ok]).mean()),
        }
        if view == "V7" and condition == "cab":
            for i, r in enumerate(rays):
                if (r["x"], r["y"]) in [(710, 830), (741, 821)]:
                    report[f"{view}-{condition}"][str((r["x"], r["y"]))] = {
                        "nearest": float(nearest[i]),
                        "filtered": float(filtered[i]),
                        "measured": float(gpu[i]),
                        "contact": float(local[i]),
                    }
args.dest.write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report))
