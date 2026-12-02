"""Independent Lambert-card check of Cycles directional irradiance and cloud-space orientation."""

import argparse, json, math
from pathlib import Path
import numpy as np
from exr import read_exr, layer_rgb

p = argparse.ArgumentParser()
p.add_argument("source", type=Path)
p.add_argument("reference", type=Path)
args = p.parse_args()
s = json.loads((args.source / "scene.json").read_text())
sun = s["lighting"]["sun"]
L = np.array(sun["direction"])
W, H = 320, 180
cam = np.array(s["camera"]["world"]).reshape(4, 4).T
pr = np.array(s["camera"]["projection"]).reshape(4, 4).T
ys, xs = np.mgrid[:H, :W]
N = np.stack(
    (2 * (xs + 0.5) / W - 1, 1 - 2 * (ys + 0.5) / H, np.ones_like(xs), np.ones_like(xs)), axis=-1
)
v = N @ np.linalg.inv(pr).T
d = (v[:, :, :3] / v[:, :, 3, None]) @ cam[:3, :3].T
origin = cam[:3, 3]
dist = (2.68 - origin[1]) / d[:, :, 1]
position = origin + dist[:, :, None] * d
bounds = s["audit"]["bounds"]
m = (
    (dist > 0)
    & (position[:, :, 0] > bounds[0][0] + 0.5)
    & (position[:, :, 0] < bounds[1][0] - 0.5)
    & (position[:, :, 2] > bounds[0][2] + 0.5)
    & (position[:, :, 2] < bounds[1][2] - 0.5)
)
ground = position[:, :, [0, 2]] - L[[0, 2]] * (2.68 / max(0.05, L[1]))
uv = np.clip(ground / 100 + 16, 0, 32)
index = np.floor(uv).astype(int)
f = uv - index
x = index[:, :, 0]
y = index[:, :, 1]
grid = np.floor(np.clip(np.array(sun["cloudRatio"]).reshape(33, 33), 0, 2) * 127.5 + 0.5) / 127.5
c = (1 - f[:, :, 1]) * ((1 - f[:, :, 0]) * grid[y, x] + f[:, :, 0] * grid[y, np.minimum(32, x + 1)]) + f[
    :, :, 1
] * (
    (1 - f[:, :, 0]) * grid[np.minimum(y + 1, 32), x]
    + f[:, :, 0] * grid[np.minimum(y + 1, 32), np.minimum(x + 1, 32)]
)
pred = (0.5 / math.pi) * sun["irradiance"] * L[1] * c[:, :, None] * np.array(sun["color"])
actual = layer_rgb(read_exr(args.reference / "reference.exr"), "Combined")
rel = (actual[m] - pred[m]) / np.maximum(pred[m], 1e-12)
report = {
    "pixels": int(m.sum()),
    "medianSignedRelativeError": float(np.median(rel)),
    "p95AbsoluteRelativeError": float(np.percentile(abs(rel), 95)),
    "maxAbsoluteRelativeError": float(abs(rel).max()),
    "expectedCloudRange": [float(c[m].min()), float(c[m].max())],
}
(args.reference / "analytic.json").write_text(json.dumps(report, indent=2))
print(report)
if report["p95AbsoluteRelativeError"] > 0.015:
    raise SystemExit("Cloud transport failed the 1.5% Lambert-card gate")
