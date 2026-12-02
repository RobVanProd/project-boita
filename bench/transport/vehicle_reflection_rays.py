"""Classify first reflected opaque hits from the pickup rims in the matched road fixture."""

import argparse
import json
from pathlib import Path

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

from compare import raw_file, statistics
from exr import layer_rgb, read_exr
from match import verify


def unit(vectors):
    return vectors / np.maximum(1e-10, np.linalg.norm(vectors, axis=-1, keepdims=True))


def classify(name):
    if name == "":
        return "escaped fixture"
    if "asphalt" in name or "pavement" in name or "concrete" in name:
        return "road and pavement"
    if name.startswith("MI_veh"):
        return "vehicle"
    return "other scenery"


def opaque_bvh(fixture, data):
    positions = np.memmap(fixture / "geometry.bin", dtype="<f4", mode="r")
    parts, materials = [], []
    for mesh in data["meshes"]:
        material = data["materials"][mesh["material"]]
        if material["transparent"] or material["alphaTest"]:
            continue
        attr = mesh["attributes"]["position"]
        first = attr["offset"] // 4
        triangles = positions[first:first + attr["length"]].reshape(-1, 3, 3)
        parts.append(triangles)
        materials.append(np.full(len(triangles), mesh["material"], dtype=int))
    bvh = EmbreeScene()
    mesh_buffer = TriangleMesh(bvh, np.concatenate(parts))
    material_ids = np.concatenate(materials)
    return bvh, mesh_buffer, material_ids


def measure(fixture, runtime, reference, resolved):
    geometry = verify(fixture, runtime)
    data = json.loads((fixture / "scene.json").read_text(encoding="utf-8-sig"))
    bvh, mesh_buffer, material_ids = opaque_bvh(fixture, data)
    names = [entry["name"] for entry in data["materials"]]
    camera = data["camera"]
    w, h = camera["width"], camera["height"]
    world = np.array(camera["world"]).reshape(4, 4).T
    lens = np.array(camera["projection"]).reshape(4, 4).T
    refs = [read_exr(reference / str(seed) / "reference.exr") for seed in (17, 83)]
    ids = refs[0]["transport.Material Index.X"].round().astype(int)
    rim_ids = [i for i, name in enumerate(names) if "_m_veh_rim" in name]
    interior = np.isin(ids, np.array(rim_ids) + 1)
    for axis in (0, 1):
        for step in (-1, 1):
            interior &= ids == np.roll(ids, step, axis)
    interior[[0, -1], :] = False
    interior[:, [0, -1]] = False
    y, x = np.where(interior)
    rays = unit(np.stack((((x + .5) / w * 2 - 1) / lens[0, 0],
                          (1 - (y + .5) / h * 2) / lens[1, 1], -np.ones(len(y))), axis=1) @ world[:3, :3].T)
    origins = np.broadcast_to(world[:3, 3], rays.shape).astype("f")
    primary = bvh.run(origins, rays.astype("f"), output=1)
    matched = (primary["geomID"] >= 0) & np.isin(material_ids[primary["primID"].clip(min=0)], rim_ids)
    pos = origins + rays * primary["tfar"][:, None]
    normal = unit(raw_file(runtime / "normals.f32", w, h)[interior])
    reflected = unit(rays - 2 * normal * (normal * rays).sum(1, keepdims=True))
    geometric_normal = unit(primary["Ng"])
    geometric_normal[(geometric_normal * rays).sum(1) > 0] *= -1
    # A normal map can send a reflection below its actual triangle. Keep those
    # samples distinct from a valid ray that reaches another spoke or the road.
    below_surface = (geometric_normal * reflected).sum(1) <= 0
    secondary = bvh.run((pos + geometric_normal * .0005).astype("f"), reflected.astype("f"), output=1)
    donors = np.array([names[material_ids[prim]] if hit >= 0 else ""
                       for prim, hit in zip(secondary["primID"], secondary["geomID"])])
    classes = np.array([classify(name) for name in donors], dtype=object)
    classes[below_surface] = "below geometric surface"
    ref = np.mean([layer_rgb(r, "Combined") for r in refs], axis=0)[interior]
    live = raw_file(resolved if resolved else runtime / "beauty-composite.f32", w, h)[interior]
    groups = {}
    for label in ["all interior", "matched primary", *np.unique(classes[matched])]:
        take = np.ones(len(x), dtype=bool) if label == "all interior" else matched.copy()
        if label not in ("all interior", "matched primary"):
            take &= classes == label
        result = statistics(live, ref, take)
        if result is not None:
            counts = np.unique(donors[take], return_counts=True)
            result["firstHitMaterials"] = dict(zip(counts[0].tolist(), counts[1].tolist()))
            groups[label] = result
    return {"geometry": geometry, "width": w, "height": h, "groups": groups}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("fixture", "runtime", "reference", "output"):
        p.add_argument(key, type=Path)
    p.add_argument("--resolved", type=Path)
    a = p.parse_args()
    a.output.parent.mkdir(parents=True, exist_ok=True)
    a.output.write_text(json.dumps(measure(a.fixture, a.runtime, a.reference, a.resolved), indent=2))
