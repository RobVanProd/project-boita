"""Test whether the new per-path boundary reproduces the archived isolated direct sky."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("directory", type=Path)
args = p.parse_args()
root = args.directory
study = json.loads((root / "street-registration.json").read_text())
prior = json.loads(gzip.decompress(Path("docs/media/cabin-aperture/paths-8192.json.gz").read_bytes()))
cfg = study["weather"]["noon"]
sky_file = Path("public" + cfg["skyFile"])
if hashlib.sha256(sky_file.read_bytes()).hexdigest() != cfg["skySHA256"]:
    raise ValueError("Sky fingerprint changed")
sky = np.asarray(Image.open(sky_file).convert("RGB"), dtype=float) / 255
H, W = sky.shape[:2]


def radiance(direction):
    x = ((np.arctan2(direction[:, 2], direction[:, 0]) / (2*np.pi) + cfg["azimuthTurns"]) % 1)*W-.5
    y = (np.arccos(np.clip(direction[:, 1], -1, 1)) * 2/np.pi)*H-.5
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = (x-ix)[:, None], (y-iy)[:, None]
    def sample(i, j):
        return sky[j.clip(0, H-1), i % W]
    e = ((1-u)*sample(ix, iy)+u*sample(ix+1, iy))*(1-v) + ((1-u)*sample(ix, iy+1)+u*sample(ix+1, iy+1))*v
    t = np.clip((direction[:, 1]+.18)/.168, 0, 1)
    return (np.exp2(3*e)-1) * cfg["skyRadiance"] * (t*t*(3-2*t))[:, None]


report = []
for view in study["views"]:
    s = view["exits"]
    raw = gzip.decompress((root / s["filename"]).read_bytes())
    assert hashlib.sha256(raw).hexdigest() == s["rawSHA256"]
    f = np.frombuffer(raw, "<f4").reshape(-1, 12).astype(float)
    assert len(f) == sum(w["direct"]+w["bounced"] for w in s["summary"])
    assert np.isfinite(f).all() and np.max(np.abs(np.linalg.norm(f[:, 3:6], axis=1)-1)) < 1e-6
    assert np.all((f[:, 6:9] >= 0) & (f[:, 6:9] <= 1.00001))
    count = sum(w["launched"] for w in s["summary"])
    row = dict(view=view["id"], time=view["time"], launched=count, escaped=len(f),
               truncationWeightRGBPerLaunch=(np.sum([w["truncatedWeightRGB"] for w in s["summary"]], axis=0) / count).tolist())
    flags = gzip.decompress((root / s["rigidFlags"]["filename"]).read_bytes())
    assert hashlib.sha256(flags).hexdigest() == s["rigidFlags"]["rawSHA256"]
    mask = np.frombuffer(flags, "u1")
    upward = (f[:,10] == 0) & (f[:,4] > 0)
    assert len(mask) == len(f) and np.all(mask[~upward] == 0)
    Y = np.asarray([.2126,.7152,.0722])
    skyY = (radiance(f[upward,3:6]) * f[upward,6:9]) @ Y
    row["rigidNoon"] = {
        "upwardDirectRays": int(upward.sum()),
        "settlementInstances": s["rigidFlags"]["settlementInstances"],
        "fleetInstances": s["rigidFlags"]["fleetInstances"],
        "fractionOfUpwardDirectSkyYBlocked": {
            name: float(skyY[select].sum()/skyY.sum())
            for name,select in [("settlement", (mask[upward]&1)>0), ("otherCars",(mask[upward]&2)>0),
                                ("union", mask[upward]!=0)]}}
    if view["time"] == 42:
        # Reconstitute the old infinite-road closure for the independent direct term.
        road = (f[:, 4] < -1e-8) & (f[:, 1] > 2.676)
        first = f[(f[:, 10] == 0) & ~road]
        rgb = radiance(first[:, 3:6]) * first[:, 6:9]
        evaluated = []
        for w in s["summary"]:
            v = rgb[first[:, 9] == w["index"]].sum(axis=0) / w["launched"]
            evaluated.append(v)
        saved = np.asarray([np.mean([t["depth"][0] for t in w["trials"]["scattering"]], axis=0)
                           for w in prior["views"][view["id"]]["accepted"]])
        a, b = np.asarray(evaluated) @ Y, saved @ Y
        row.update(directSkyMean=float(a.mean()), isolated8192Mean=float(b.mean()),
                   bias=float((a.sum()-b.sum())/b.sum()), normalizedAbsoluteError=float(abs(a-b).sum()/b.sum()))
    report.append(row)
(root/"exit-check.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf8")
print(json.dumps(report, indent=2))
