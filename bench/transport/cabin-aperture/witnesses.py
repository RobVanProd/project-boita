"""Prepare only registered facial pixels and the measured dry-road reflectance control."""

import gzip, hashlib, json, sys, zipfile
from pathlib import Path
import numpy as np

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
source = Path("docs/media/skin-channel")
road = Path("docs/media/hero-paint/road-visibility/native-readback.zip")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def field(z, key):
    return np.frombuffer(gzip.decompress(z.read(key + ".f32.gz")), "<f4").reshape(-1, 4)


with zipfile.ZipFile(road) as z:
    p, n, a = (field(z, k) for k in ("position", "normals", "albedo"))
    keep = (
        (p[:, 3] > 0.99)
        & (n[:, 1] > 0.65)
        & (np.abs(p[:, 1] - 2.676) < 0.016)
        & (np.abs(p[:, 0] - (-34 + 9 * np.sin(p[:, 2] / 108))) < 4.225)
    )
    assert keep.sum() == 8531
    pavement = np.median(a[keep, :3], axis=0).tolist()
# Select one original receiver nearest each quadrant centre, within a declared rectangle.
regions = {
    "V7": {
        "forehead": [934, 380, 983, 402],
        "screen-left cheek": [908, 444, 938, 475],
        "screen-right cheek": [978, 444, 1008, 475],
        "chin": [943, 481, 978, 503],
        "neck": [933, 516, 984, 542],
    },
    "V5": {
        "upper side of head": [320, 460, 368, 484],
        "upper neck": [195, 530, 265, 554],
        "neck behind ear": [300, 540, 362, 573],
        "lower neck": [176, 615, 242, 651],
    },
}
proof = {
    "roadArchive": digest(road.read_bytes()),
    "roadSamples": int(keep.sum()),
    "medianRoadRGB": pavement,
    "regions": regions,
    "views": {},
}
for view, areas in regions.items():
    meta = source / ("candidate-" + view + ".json.gz")
    binary = source / ("candidate-" + view + ".f32.gz")
    j = json.loads(gzip.decompress(meta.read_bytes()))
    raw = gzip.decompress(binary.read_bytes())
    if digest(raw) != j["rawHash"]:
        raise ValueError("Registered skin buffer hash mismatch")
    f = np.frombuffer(raw, "<f4").reshape(-1, len(j["cols"]))
    px = f[:, 0].astype(int)
    x, y = px % 1920, px // 1920
    samples = []
    for name, (x0, y0, x1, y1) in areas.items():
        for fx, fy in [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)]:
            q = np.flatnonzero((x >= x0) & (x < x1) & (y >= y0) & (y < y1))
            it = q[
                np.argmin(
                    (x[q] - (x0 + fx * (x1 - x0))) ** 2
                    + (y[q] - (y0 + fy * (y1 - y0))) ** 2
                )
            ]
            samples.append(
                dict(
                    group=name,
                    x=int(x[it]),
                    y=int(y[it]),
                    normal=f[it, 4:7].tolist(),
                    albedo=f[it, 1:4].tolist(),
                    nativeIndirect=float(f[it, 9]),
                    nativeDirect=float(f[it, 8]),
                )
            )
    if len(set((r["x"], r["y"]) for r in samples)) != len(samples):
        raise ValueError("Coincident witnesses")
    proof["views"][view] = dict(
        camera=j["camera"],
        lens=j["lens"],
        headMatrix=j["worldMatrix"],
        skinPixels=len(f),
        bundle=j["bundle"],
        sha=digest(raw),
        samples=samples,
    )
(out / "witnesses.json").write_text(json.dumps(proof, indent=2) + "\n")
