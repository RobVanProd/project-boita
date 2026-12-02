"""Measure the workshop siding profile, real sun blockers, and sensitivity to displacement of the receiving point."""

import argparse, json
from pathlib import Path
import numpy as np
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh
from compare import raw_file
from exr import read_exr, layer_rgb

p = argparse.ArgumentParser()
p.add_argument("fixture", type=Path)
p.add_argument("reference", type=Path)
p.add_argument("output", type=Path)
p.add_argument("--resolved", type=Path)
p.add_argument("--readback", type=Path)
args = p.parse_args()
if args.readback:
    from match import verify

    verify(args.fixture, args.readback)
s = json.loads((args.fixture / "scene.json").read_text())
blob = np.fromfile(args.fixture / "geometry.bin", "<f4")
tri = []
mats = []
for mesh in s["meshes"]:
    record = s["materials"][mesh["material"]]
    if record["transparent"] or record["alphaTest"]:
        continue
    a = mesh["attributes"]["position"]
    pts = blob[a["offset"] // 4 : a["offset"] // 4 + a["length"]].reshape(-1, 3, 3)
    tri.append(pts)
    mats.extend([mesh["material"]] * len(pts))
tri = np.concatenate(tri)
ids = np.asarray(mats)
acc = EmbreeScene()
geometry = TriangleMesh(acc, tri)
names = np.array([m["name"] for m in s["materials"]])
cx = np.array(s["camera"]["world"]).reshape(4, 4).T
pr = np.array(s["camera"]["projection"]).reshape(4, 4).T
w, h = 320, 180
r = read_exr(args.reference / "17/reference.exr")
b = read_exr(args.reference / "83/reference.exr")
ci = r["transport.Material Index.X"].round().astype(int)
facade_id = int(np.where(names == "workshop-exposed-clapboard")[0][0])
mask = ci == facade_id + 1
for axis in (0, 1):
    for step in (-1, 1):
        mask &= np.roll(ci == facade_id + 1, step, axis=axis)
ys, xs = np.where(mask)
count = len(xs)
sun = np.array(s["lighting"]["sun"]["direction"])


def primary(dx, dy):
    vx = ((xs + dx) / w * 2 - 1) / pr[0, 0]
    vy = (1 - (ys + dy) / h * 2) / pr[1, 1]
    rays = np.column_stack([vx, vy, -np.ones(count)]) @ cx[:3, :3].T
    rays /= np.linalg.norm(rays, axis=1, keepdims=True)
    origin = np.tile(cx[:3, 3], (count, 1)).astype("f")
    hit = acc.run(origin, rays.astype("f"), output=1)
    pt = origin + rays * hit["tfar"][:, None]
    normal = hit["Ng"].astype(float)
    normal /= np.maximum(1e-10, np.linalg.norm(normal, axis=1, keepdims=True))
    return pt, normal, names[ids[np.maximum(0, hit["primID"])]]


def blockers(sample_points, normal, bias):
    direction = np.tile(sun, (count, 1)).astype("f")
    hit = acc.run((sample_points + 0.0003 * direction + bias * normal).astype("f"), direction, output=1)
    occluded = hit["geomID"] >= 0
    return occluded, names[ids[np.maximum(0, hit["primID"])]], hit["tfar"]


def layer(name):
    return (layer_rgb(r, name) + layer_rgb(b, name)) * 0.5


physical = layer("Combined")[mask]
rn = layer("Normal")[:, :, [0, 2, 1]]
rn[:, :, 2] *= -1
live = {
    k: raw_file((args.readback or args.fixture) / (k + ".f32"), w, h)[mask]
    for k in ["normals", "albedo", "direct", "indirect", "reflections", "beauty-composite"]
}
lum = np.array([0.2126, 0.7152, 0.0722])
raw = (live["direct"] @ lum) / np.maximum(0.0001, live["albedo"] @ lum)
pt, n, cam_mat = primary(0.5, 0.5)
unbiased, casters, dist = blockers(pt, n, 0)
offset, _, _ = blockers(pt, n, 0.065)
votes = {name: int(np.sum(unbiased & (casters == name))) for name in np.unique(casters[unbiased])}
siding = unbiased & (casters == "original-siding") & (dist < 0.5)
geomlit = ~unbiased
live_gain = raw / np.median(raw[geomlit])
area_siding = np.zeros(count)
area_solar = np.zeros(count)
area_raised = np.zeros(count)
area_camera_lip = np.zeros(count)
for dx in (np.arange(4) + 0.5) / 4:
    for dy in (np.arange(4) + 0.5) / 4:
        pos, norm, cm = primary(dx, dy)
        blk, mt, t = blockers(pos, norm, 0)
        hi, _, _ = blockers(pos, norm, 0.065)
        area_solar += blk / 16
        area_raised += hi / 16
        area_siding += (blk & (mt == "original-siding") & (t < 0.5)) / 16
        area_camera_lip += (cm == "original-siding") / 16
report = {
    "interiorPixels": count,
    "unbiasedCenterBlockerMaterialCounts": votes,
    "realNarrowLipCenterHits": int(siding.sum()),
    "geometricCenterShadowEscapesAt65mm": int((siding & ~offset).sum()),
    "geometricCenterShadowEscapesByNormalDisplacementMm": {
        str(mm): int((siding & ~blockers(pt, n, mm / 1000)[0]).sum()) for mm in [1, 3, 5, 10, 20, 40, 65]
    },
    "anySubpixelLipShadow": int((area_siding > 0).sum()),
    "subpixelShadowAreaMean": float(area_siding.mean()),
    "cameraSeesSubpixelEdgeFraction": float(area_camera_lip.mean()),
    "normYStd": [float(live["normals"][:, 1].std()), float(rn[mask][:, 1].std())],
}
for tag, subset in {
    "centerSidingShade": siding,
    "centerNonOccluded": geomlit,
    "areaShadowedOverHalf": (area_siding >= 0.5),
    "areaUnoccluded": (area_solar == 0),
    "containsLip": area_siding > 0,
}.items():
    if not subset.any():
        continue
    data = {
        "samples": int(subset.sum()),
        "liveDirectGainMedian": float(np.median(live_gain[subset])),
        "pathLuminance": float(np.mean(physical[subset] @ lum)),
        "onlineLuminance": float(np.mean(live["beauty-composite"][subset] @ lum)),
        "blockedSubpixelFraction": float(area_solar[subset].mean()),
        "blockedAt65mm": float(area_raised[subset].mean()),
    }
    if args.resolved:
        data["resolvedLuminance"] = float(np.mean(raw_file(args.resolved, w, h)[mask][subset] @ lum))
    report[tag] = data
report["albedoRMS"] = float(
    np.sqrt(np.mean((live["albedo"] - layer("albedo")[mask]) ** 2) / np.mean(layer("albedo")[mask] ** 2))
)
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2))
