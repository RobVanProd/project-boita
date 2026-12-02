"""Ray-check a linear WebGPU sun-light AOV against the exported opaque-triangle BVH."""

import argparse, json
from collections import Counter
from pathlib import Path
import numpy as np
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh
from PIL import Image
from compare import raw_file
from exr import read_exr, layer_rgb

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("fixture", type=Path)
p.add_argument("output", type=Path)
p.add_argument("--reference", type=Path)
args = p.parse_args()
s = json.loads((args.fixture / "scene.json").read_text())
blob = np.fromfile(args.fixture / "geometry.bin", "<f4")
triangles = []
material_ids = []
objects = []
for i, mesh in enumerate(s["meshes"]):
    material = s["materials"][mesh["material"]]
    if material["transparent"] or material["alphaTest"]:
        continue
    a = mesh["attributes"]["position"]
    tri = blob[a["offset"] // 4 : a["offset"] // 4 + a["length"]].reshape(-1, 3, 3)
    triangles.append(tri)
    material_ids.extend([mesh["material"]] * len(tri))
    objects.extend([i] * len(tri))
t = np.concatenate(triangles)
mat = np.asarray(material_ids)
obj = np.asarray(objects)
acc = EmbreeScene()
geometry = TriangleMesh(acc, t)
camera = s["camera"]
w, h = camera["width"], camera["height"]
world = np.array(camera["world"]).reshape(4, 4).T
proj = np.array(camera["projection"]).reshape(4, 4).T
yy, xx = np.mgrid[:h, :w]
x = (xx.ravel() + 0.5) / w * 2 - 1
y = 1 - (yy.ravel() + 0.5) / h * 2
rays = np.stack((x / proj[0, 0], y / proj[1, 1], -np.ones_like(x)), axis=-1) @ world[:3, :3].T
rays /= np.linalg.norm(rays, axis=1, keepdims=True)
org = np.tile(world[:3, 3], (len(rays), 1)).astype("f")
hit = acc.run(org, rays.astype("f"), output=1)
pos = org + rays * np.minimum(hit["tfar"], 1000)[:, None]
valid = hit["geomID"] >= 0
index = np.maximum(hit["primID"], 0)
names = np.array([a["name"] for a in s["materials"]])
primary = names[mat[index]]
road = valid & (np.char.find(primary.astype(str), "asphalt") >= 0)
sun = np.array(s["lighting"]["sun"]["direction"])
direction = np.tile(sun, (len(rays), 1)).astype("f")
shade = acc.run((pos + direction * 0.006).astype("f"), direction, output=1)
block = (shade["geomID"] >= 0) & (shade["tfar"] < 350)
blockindex = np.maximum(0, shade["primID"])
ml = names[mat[blockindex]]
owner = np.array([mesh["name"] for mesh in s["meshes"]])[obj[blockindex]]
normal = raw_file(args.fixture / "normals.f32", w, h).reshape(-1, 3)
color = raw_file(args.fixture / "albedo.f32", w, h).reshape(-1, 3)
direct = raw_file(args.fixture / "direct.f32", w, h).reshape(-1, 3)
lum = np.array([0.2126, 0.7152, 0.0722])
scalar = (direct @ lum) / np.maximum(0.0001, (color @ lum) * np.maximum(0.0001, normal @ sun))
unblocked = road & ~block
scale = np.median(scalar[unblocked])
atten = scalar / max(1e-8, scale)
report = {}


def group(name, mask):
    if not mask.any():
        return
    keys = Counter(ml[mask]) if name != "unoccluded-road" else {}
    report[name] = {
        "pixels": int(mask.sum()),
        "unoccludedNormalizedDirectPercentiles": np.round(
            np.percentile(atten[mask], [5, 25, 50, 75, 95]), 5
        ).tolist(),
        "medianRawDirect": float(np.median((direct @ lum)[mask])),
        "fractionBelowHalfUnoccluded": float(np.mean(atten[mask] < 0.5)),
        "principalCasterMaterials": dict(list(keys.most_common(6))) if keys else {},
    }
    if name == "blocked-road":
        for m, n in keys.most_common(12):
            sub = mask & (ml == m)
            xy = np.where(sub)[0]
            k = xy[len(xy) // 2]
            report[name].setdefault("casters", []).append(
                {
                    "name": m,
                    "object": owner[k],
                    "pixels": n,
                    "medianNorm": float(np.median(atten[sub])),
                    "exampleXY": [int(k % w), int(k // w)],
                    "exampleXYZ": np.round(pos[k], 3).tolist(),
                    "exampleRayHitDistance": float(shade["tfar"][k]),
                }
            )


group("unoccluded-road", unblocked)
group("blocked-road", road & block)
group("vehicle-shadows", road & block & (np.char.find(ml.astype(str), "veh") >= 0))
if args.reference:
    seeds = [read_exr(args.reference / str(seed) / "reference.exr") for seed in (17, 83)]
    layer = lambda name: np.mean([layer_rgb(v, name) for v in seeds], axis=0).reshape(-1, 3)
    live = {
        n: raw_file(args.fixture / (n + ".f32"), w, h).reshape(-1, 3)
        for n in ("direct", "indirect", "reflections", "beauty-composite")
    }
    physical = {
        "beauty": layer("Combined"),
        "diffuseDirect": layer("Diffuse Direct") * layer("Diffuse Color"),
        "diffuseIndirect": layer("Diffuse Indirect") * layer("Diffuse Color"),
        "glossyDirect": layer("Glossy Direct") * layer("Glossy Color"),
        "glossyIndirect": layer("Glossy Indirect") * layer("Glossy Color"),
    }

    hit_reflect = acc.run(
        (pos + np.maximum(normal @ sun, 0.01)[:, None] * normal * 0.005).astype("f"),
        (rays - 2 * np.sum(rays * normal, axis=1)[:, None] * normal).astype("f"),
        output=1,
    )
    reflect_name = names[mat[np.maximum(0, hit_reflect["primID"])]]
    # Identify pole by its material under the vertical shaft at the middle of the building.
    cc = np.column_stack((np.tile(np.arange(w), h), np.repeat(np.arange(h), w)))
    polepts = valid & (cc[:, 0] >= 180) & (cc[:, 0] <= 185) & (cc[:, 1] >= 5) & (cc[:, 1] <= 25)
    shaft = Counter(primary[polepts])
    report["shaftPrimaryVotes"] = dict(shaft)
    material = shaft.most_common(1)[0][0] if shaft else "preservative-treated-wood"
    pshadow = road & block & (ml == material)
    preflect = road & (hit_reflect["geomID"] >= 0) & (reflect_name == material) & (~pshadow)
    masks = {
        "unoccluded-road": road & ~block,
        "under-truck": road & block & (np.char.find(ml.astype(str), "veh") >= 0),
        "pole-solar": pshadow,
        "pole-reflected": preflect,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        args.output.with_suffix(".npz"),
        **{k: m.reshape(h, w) for k, m in masks.items()},
        reflectionHitsVehicle=(
            (hit_reflect["geomID"] >= 0) & (np.char.find(reflect_name.astype(str), "veh") >= 0)
        ).reshape(h, w),
    )
    for label, mask in masks.items():
        if not mask.any():
            continue
        rays_hit_vehicle = (hit_reflect["geomID"] >= 0) & (
            np.char.find(reflect_name.astype(str), "veh") >= 0
        )
        report.setdefault("radiance", {})[label] = {
            "pixels": int(mask.sum()),
            "liveMeans": {k: float(np.mean(a[mask] @ lum)) for k, a in live.items()},
            "cyclesMeans": {k: float(np.mean(a[mask] @ lum)) for k, a in physical.items()},
            "shapeXY": [np.min(cc[mask], axis=0).tolist(), np.max(cc[mask], axis=0).tolist()],
            "mirrorRayFirstHitsVehicleFraction": float(np.mean(rays_hit_vehicle[mask])),
            "mirrorRayFirstHitsAnyFraction": float(np.mean(hit_reflect["geomID"][mask] >= 0)),
        }
im = np.zeros((h * w, 3), float)
im[road] = 0.32
im[road & block] = [1.0, 0, 0]
im[road & (atten < 0.5)] = [0, 0.7, 1]
im[road & block & (atten < 0.5)] = [1, 1, 1]
args.output.parent.mkdir(parents=True, exist_ok=True)
Image.fromarray((255 * im.reshape(h, w, 3)).astype("uint8")).resize(
    (640, 360), Image.Resampling.NEAREST
).save(args.output.with_suffix(".png"))
args.output.write_text(json.dumps(report, indent=2))
print(
    args.fixture.name,
    [
        (k, v["pixels"], v["unoccludedNormalizedDirectPercentiles"][2])
        for k, v in report.items()
        if "unoccludedNormalizedDirectPercentiles" in v
    ],
)
print(report.get("blocked-road", {}).get("casters", [])[:5])
