"""Calibrate both sky-offset estimators on known subpixel displacements at all recorded camera poses."""

import argparse
import json
import runpy
from pathlib import Path

import numpy as np


def camera_homography(reference, current, width, height):
    # Conventional computer-vision camera axes are right, down, forward.
    def matrices(p):
        f = 0.5 * height / np.tan(np.deg2rad(p["fov"]) / 2)
        k = np.array([[f, 0, (width - 1) / 2], [0, f, (height - 1) / 2], [0, 0, 1]])
        world = np.reshape(p["world"], (4, 4), order="F")[:3, :3]
        return k, world @ np.diag([1.0, -1.0, -1.0])

    k0, r0 = matrices(reference)
    k1, r1 = matrices(current)
    return k0 @ r0.T @ r1 @ np.linalg.inv(k1)


def synthetic_camera(pose, reference, u, v, offset, width, height):
    # Nonseparable continuous field, evaluated analytically, without resampling
    # any image made by either estimator. Frequencies span broad and fine clouds.
    waves = [
        (17.0, 0.012, 0.008, 0.3),
        (12.0, -0.014, 0.018, 3.4),
        (7.0, 0.027, 0.019, -1.2),
        (6.0, 0.021, -0.041, 1.8),
        (4.0, -0.052, 0.031, 2.1),
        (3.0, 0.067, -0.042, -2.0),
    ]
    margin = 18
    x0 = max(0, int(np.floor(u.min())) - margin)
    x1 = min(width, int(np.ceil(u.max())) + margin + 1)
    y0 = max(0, int(np.floor(v.min())) - margin)
    y1 = min(height, int(np.ceil(v.max())) + margin + 1)
    py, px = np.mgrid[y0:y1, x0:x1]
    h = camera_homography(reference, pose, width, height)
    total = np.zeros_like(px, dtype=float)
    # Gaussian quadrature integrates the displayed signal across a unit pixel.
    for dx in [-1 / np.sqrt(12), 1 / np.sqrt(12)]:
        for dy in [-1 / np.sqrt(12), 1 / np.sqrt(12)]:
            x, y = px + dx - offset[0], py + dy - offset[1]
            z = h[2, 0] * x + h[2, 1] * y + h[2, 2]
            ax = (h[0, 0] * x + h[0, 1] * y + h[0, 2]) / z
            ay = (h[1, 0] * x + h[1, 1] * y + h[1, 2]) / z
            total += 173 + sum(
                a * np.sin(2 * np.pi * (fx * ax + fy * ay) + phase)
                for a, fx, fy, phase in waves
            )
    image = np.full((height, width), 173.0, dtype=np.float32)
    image[y0:y1, x0:x1] = np.round(total / 4)
    return image


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for key in ["candidate", "baseline", "foreground", "out"]:
        p.add_argument("--" + key, required=True, type=Path)
    args = p.parse_args()
    bench = runpy.run_path(str(Path(__file__).with_name("sky-bearing.py")))
    width, height = bench["WIDTH"], bench["HEIGHT"]
    yy, xx = np.mgrid[: int(height * 0.34), :width]
    x, y = xx.ravel(), yy.ravel()
    shape = bench["read_foreground"](args.foreground)
    current, before = [
        bench["collect"](folder, x, y, shape)
        for folder in [args.candidate, args.baseline]
    ]
    common = current[0] & before[0]
    x, y = x[common], y[common]
    poses = current[2]
    initial = poses["fixed-42"]
    reference = synthetic_camera(initial, initial, x, y, [0, 0], width, height)
    sweeps = [[0.0, 0.0], [0.14, -0.08], [0.27, -0.05], [-0.22, 0.31], [1.5, -1.25]]
    trials = []
    for offset in sweeps:
        for name in bench["NAMES"][1:]:
            _, u, v, *_ = current[1][name]
            u, v = u[common], v[common]
            target = synthetic_camera(poses[name], initial, u, v, offset, width, height)
            a = bench["register"](reference[y, x], target, u, v)
            b = bench["register_cubic"](reference, target, x, y, u, v)
            trials.append(
                {
                    "pose": name,
                    "truth": offset,
                    **{
                        engine: {
                            "estimate": fit["offsetPx"],
                            "errorPx": float(
                                np.linalg.norm(np.subtract(fit["offsetPx"], offset))
                            ),
                        }
                        for engine, fit in [("bilinear", a), ("cubic", b)]
                    },
                }
            )
    worst = {k: max(t[k]["errorPx"] for t in trials) for k in ["bilinear", "cubic"]}
    threshold = bench["GUARDS"]["maxYawPx"]
    classification = {
        k: all(
            (np.linalg.norm(c[k]["estimate"]) <= threshold)
            == (np.linalg.norm(c["truth"]) <= threshold)
            for c in trials
        )
        for k in worst
    }
    status = all(classification.values()) and max(worst.values()) < 0.025
    report = {
        "status": "PASSED" if status else "FAILED",
        "angles": 12,
        "displacements": sweeps,
        "commonRays": int(common.sum()),
        "method": "Analytic continuous angular chart with pixel-area quadrature and 8-bit rounding. Independent CV homographies project the chart at each real camera.",
        "maxYawGuardPx": threshold,
        "correctGuardClassification": classification,
        "worstVectorErrorPx": worst,
        "measurements": trials,
    }
    args.out.write_text(json.dumps(report, indent=2))
    print(report["status"], worst, classification)
    if not status:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
