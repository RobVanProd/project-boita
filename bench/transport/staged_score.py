"""Independently score staged weather variants against frozen Cycles HDR and production controls."""

import argparse, json
from pathlib import Path
import numpy as np
from compare import raw_file, statistics
from exr import read_exr, layer_rgb
from match import verify

p = argparse.ArgumentParser(description=__doc__)
for key in ("baseline", "candidate", "reference", "output"):
    p.add_argument(key, type=Path)
p.add_argument("--shadow-masks", type=Path)
args = p.parse_args()
digest = verify(args.baseline, args.candidate)
s = json.loads((args.baseline / "scene.json").read_text())
a, b = [read_exr(args.reference / str(seed) / "reference.exr") for seed in (17, 83)]


def layer(name):
    return (layer_rgb(a, name) + layer_rgb(b, name)) * 0.5


physical = layer("Combined")
h, w, _ = physical.shape


def load(root, name):
    return raw_file(root / (name + ".f32"), w, h)


def erode(mask):
    out = mask.copy()
    for axis in (0, 1):
        for step in (-1, 1):
            out &= np.roll(mask, step, axis=axis)
    out[[0, -1], :] = False
    out[:, [0, -1]] = False
    return out


m = a["transport.Material Index.X"].round().astype(int)
interior = np.ones_like(m, dtype=bool)
for axis in (0, 1):
    for step in (-1, 1):
        interior &= m == np.roll(m, step, axis=axis)
interior[[0, -1], :] = False
interior[:, [0, -1]] = False
intrinsic = ["albedo", "normals", "roughness", "coverage"]
changed = np.zeros((h, w), bool)
properties = {}
for prop in intrinsic:
    delta = np.abs(load(args.baseline, prop) - load(args.candidate, prop)).max(axis=2)
    properties[prop] = int((delta > 0).sum())
    changed |= delta > 0
stable = ~changed.copy()
for axis in (0, 1):
    for step in (-1, 1):
        stable &= ~np.roll(changed, step, axis=axis)
names = {r["id"] + 1: r["name"] for r in s["materials"]}
by_name = lambda predicate: np.isin(m, [i for i, name in names.items() if predicate(name.lower())])
opaque = (a["transport.primaryTransparency.X"] == 0) & (b["transport.primaryTransparency.X"] == 0)
normal = load(args.baseline, "normals")
masks = {
    "primary-geometry": interior & (m > 0),
    "sky": interior & (m == 0),
    "pavement": interior & by_name(lambda n: "asphalt" in n or "road-aggregate" in n),
    "workshop-clapboard": interior & by_name(lambda n: "workshop-exposed-clapboard" in n),
    "single-opaque-upright-surfaces": interior & (m > 0) & opaque & (np.abs(normal[:, :, 1]) < 0.25),
    "single-opaque-up-facing-surfaces": interior & (m > 0) & opaque & (normal[:, :, 1] > 0.96),
    "pickup-paint": interior & by_name(lambda n: "vehtruck_vehicle04_1_m_veh_carpaint" in n),
    "wheel-rims": interior & by_name(lambda n: "m_veh_rim" in n),
}
if args.shadow_masks:
    with np.load(args.shadow_masks) as data:
        masks.update(
            {k: data[k] for k in ["under-truck", "unoccluded-road", "pole-solar", "pole-reflected"]}
        )
        masks["truck-shadow-with-confirmed-reflected-vehicle"] = (
            data["under-truck"] & data["reflectionHitsVehicle"]
        )
luminance = np.array([0.2126, 0.7152, 0.0722])
before = {
    k: load(args.baseline, k)
    for k in ["beauty-composite", "beauty-opaque", "indirect", "reflections", "direct"]
}
after = {k: load(args.candidate, k) for k in before}
report = {
    "weather": s["lighting"]["weather"],
    "geometrySHA256": digest,
    "candidateBundle": json.loads((args.candidate / "source-bundle.json").read_text())[0],
    "changedIntrinsicByField": properties,
    "combinedIntrinsicDifferences": int(changed.sum()),
    "regions": {},
}
for name, mask in masks.items():
    active = mask & stable
    if not active.any():
        continue
    d = {"pixels": int(active.sum()), "maskPixels": int(mask.sum())}
    for view in ("beauty-composite", "beauty-opaque"):
        d[view] = {
            k: statistics(v[view], physical, active) for k, v in [("before", before), ("after", after)]
        }
    for view in ("direct", "indirect", "reflections"):
        d[view] = {
            "meanBefore": float((before[view][active] @ luminance).mean()),
            "meanAfter": float((after[view][active] @ luminance).mean()),
            "changedPixels": int((np.any(before[view] != after[view], axis=2) & active).sum()),
        }
    d["referenceSamplingError"] = float(
        np.sqrt(
            np.mean(((layer_rgb(a, "Combined")[active] - layer_rgb(b, "Combined")[active]) * 0.5) ** 2)
            / np.mean(physical[active] ** 2)
        )
    )
    report["regions"][name] = d
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2))
print(args.output, properties)
for name, r in report["regions"].items():
    v = r["beauty-composite"]
    print(
        name,
        r["pixels"],
        round(100 * v["before"]["relativeRMSE"], 2),
        round(100 * v["after"]["relativeRMSE"], 2),
        round(100 * v["after"]["relativeLuminanceBias"], 2),
    )
