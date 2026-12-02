"""Measure adjacent displayed luminance changes inside matched opaque skin and cloth."""

import argparse
import gzip
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument(
    "--registered",
    type=Path,
    help="Read matching crop and material IDs from this registered directory instead",
)
parser.add_argument("inputs", nargs="+", metavar="LABEL=DIRECTORY/IMAGE_SUFFIX")
args = parser.parse_args()
cases = {}
for spec in args.inputs:
    label, path = spec.split("=", 1)
    src = Path(path).parent
    tag = Path(path).name
    registration = args.registered or src
    cap = json.loads((registration / "capture.json").read_text())
    views = {}
    for name, (x, y, w, h) in cap["crops"].items():
        image = src / (f"{name}.png" if tag == "default" else f"{name}-{tag}.png")
        img = (
            np.asarray(Image.open(image).convert("RGB"), dtype=np.float32)[
                y : y + h, x : x + w
            ]
            / 255.0
        )
        # Local display-encoded edges are a perceptual screen diagnostic, not radiance.
        yimg = img @ np.array([0.2126, 0.7152, 0.0722])
        ids = np.frombuffer(
            gzip.decompress((registration / f"{name}-id-albedo.f32.gz").read_bytes()),
            dtype="<f4",
        ).reshape(h, w, 3)
        groups = {}
        for i, group in enumerate(("skin", "shirt")):
            keep = binary_erosion(
                (ids[..., i] > 0.98) & (np.delete(ids, i, axis=-1).sum(-1) < 0.01),
                iterations=2,
            )
            values = []
            for axis in (0, 1):
                lum = np.moveaxis(yimg, axis, 0)
                m = np.moveaxis(keep, axis, 0)
                jump = np.abs(lum[1:] - lum[:-1]) / np.maximum(
                    (lum[1:] + lum[:-1]) * 0.5, 0.05
                )
                values.extend(jump[m[1:] & m[:-1]])
            v = np.asarray(values)
            groups[group] = {
                "pairs": len(v),
                "median": float(np.median(v)),
                "p95": float(np.percentile(v, 95)),
                "p99": float(np.percentile(v, 99)),
                "overEightPercent": float(np.mean(v > 0.08)),
            }
        views[name] = groups
    cases[label] = views
args.output.write_text(json.dumps(cases, indent=2) + "\n")
for label, views in cases.items():
    print(
        label,
        [
            (k, g, round(d["p95"], 3), round(d["overEightPercent"], 4))
            for k, vs in views.items()
            for g, d in vs.items()
        ],
    )
