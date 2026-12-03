"""Restore the driver's tinted spectacle sheet on the frozen admitted sky paths."""
import argparse
import gzip
import json
import zipfile
from pathlib import Path

import numpy as np

from cabin_sky import sha, sky

Y = np.array([.2126, .7152, .0722])


def crossings(origins, directions, maximum, triangles):
    """Two-sided segment intersection. Shared triangle edges count once."""
    ts = np.full((len(origins), len(triangles)), np.inf)
    for i, (a, b, c) in enumerate(triangles):
        e1, e2 = b - a, c - a
        p = np.cross(directions, e2)
        det = p @ e1
        valid = np.abs(det) > 1e-13
        inv = np.divide(1., det, out=np.zeros_like(det), where=valid)
        s = origins - a
        u = np.einsum("ij,ij->i", s, p) * inv
        q = np.cross(s, e1)
        v = np.einsum("ij,ij->i", directions, q) * inv
        t = (q @ e2) * inv
        use = valid & (u >= -1e-8) & (v >= -1e-8) & (u + v <= 1 + 1e-8) & (t > 1e-6) & (t < maximum)
        ts[use, i] = t[use]
    ts.sort(axis=1)
    count = np.isfinite(ts[:, 0]).astype(int)
    valid_pairs = np.isfinite(ts[:, 1:]) & np.isfinite(ts[:, :-1])
    dt = np.subtract(ts[:, 1:], ts[:, :-1], where=valid_pairs, out=np.zeros_like(ts[:, 1:]))
    return count + (dt > 1e-6).sum(axis=1)


def lens_crossings(r, v, tri):
    idx = r[:, 9].astype(int)
    pts = np.asarray([w["world"] for w in v["receivers"]])
    ng = np.asarray([w["geometricNormal"] for w in v["receivers"]])
    start = (pts + .00035 * ng)[idx]
    direction = r[:, 3:6]
    stop = r[:, :3] - .00035 * direction
    delta = stop - start
    distance = np.linalg.norm(delta, axis=1)
    forward = delta / np.maximum(distance, 1e-12)[:, None]
    hit_pre = crossings(start, forward, distance, tri)
    hit_pre[r[:, 11] == 0] = 0
    hit_post = crossings(r[:, :3], direction, np.inf, tri)
    return hit_pre, hit_post


def reference(evidence):
    with zipfile.ZipFile(evidence / "cycles-noon.zip") as z:
        raw = [json.loads(z.read(name)) for name in sorted(z.namelist()) if name.startswith("street-sky-")]
    return {s["id"]: float(np.mean([p["rows"][i]["rgb"] for p in raw], axis=0) @ Y) for i, s in enumerate(raw[0]["rows"])}


def main(args):
    registered = json.loads((args.registered / "street-registration.json").read_bytes())
    donor = json.loads((args.donors / "donors.json").read_bytes())
    receipt = json.loads(args.receipt.read_bytes())
    if sha((args.donors / "donors.json").read_bytes()) != receipt["sourceManifestSHA256"]:
        raise ValueError("Changed manifest")
    shape, = [s for s in donor["objects"] if s["root"] == "Coastal traffic and parked vehicles" and s["name"] == "driver-tinted-lenses"]
    key, = shape["materials"]
    mat = donor["materials"][key]
    if mat["name"] != "driver-tinted-lenses" or not mat["transparent"] or any(mat["maps"].values()) or mat["side"] != 2:
        raise ValueError("Changed lens shader")
    geometry = donor["geometries"][shape["geometry"]]
    if geometry["indices"] or geometry["range"] != [0, geometry["count"]]:
        raise ValueError("Changed lens mesh")
    vertex_file = args.donors / geometry["attrs"]["position"]["file"]
    verts = np.frombuffer(vertex_file.read_bytes(), "<f4").reshape(-1, 3)
    # This mesh digest was recorded from the content-verified registered donor archive.
    digest = sha(vertex_file.read_bytes())
    if digest != "da896cdb248e5d805fb0f050620de47cfd37efea20d38002955071d57c2a71b0":
        raise ValueError("Changed released spectacle surface")
    base = [v for v in registered["views"] if v["time"] == 42]
    if any(v["head"] != shape["world"] for v in base):
        raise ValueError("Eyewear is not expressed in the registered head frame")
    ref = reference(args.evidence)
    closure = json.loads((args.evidence / "sky-check.json").read_bytes())
    output = []
    for v in registered["views"]:
        time, view = v["time"], v["id"]
        h = np.asarray(v["head"]).reshape(4, 4).T
        tri = (verts @ h[:3, :3].T + h[:3, 3]).reshape(-1, 3, 3)
        exits = v["exits"]
        path_data = gzip.decompress((args.registered / exits["filename"]).read_bytes())
        if sha(path_data) != exits["rawSHA256"]:
            raise ValueError("Changed original path trace")
        raw = np.frombuffer(path_data, "<f4").reshape(-1, 12)
        r = raw[(raw[:, 10] == 0) & (raw[:, 4] > 0)].astype(float)
        if np.any(r[:, 11] > 1) or not np.all(r[:, 6:9] == 1):
            raise ValueError("The two-segment lens test cannot represent this optical path")
        idx = r[:, 9].astype(int)
        counts = np.array([s["launched"] for s in exits["summary"]])
        direction = r[:, 3:6]
        hit_pre, hit_post = lens_crossings(r, v, tri)
        lens_hits = hit_pre + hit_post
        for weather, cfg in registered["weather"].items():
            mask = np.load(args.hits / f"hits-{time}-{weather}.npz")[view]
            daylight = (sky(direction, cfg) @ Y) * mask
            def energy(through):
                return np.bincount(idx, weights=daylight * (through ** lens_hits), minlength=len(counts)) / counts
            previous = energy(1.)
            tinted = energy(1. - mat["opacity"])
            opaque = energy(0.)
            rows = [{"region": w["region"], "pixel": [int(np.floor(k + .5)) for k in w["pixel"]], "before": previous[i],
                     "withSpectacles": tinted[i], "opaqueSpectacles": opaque[i]}
                    for i, w in enumerate(v["receivers"])]
            result = dict(time=time, view=view, weather=weather, originalMean=float(previous.mean()),
                          tintedMean=float(tinted.mean()), opaqueMean=float(opaque.mean()),
                          admittedRayCount=int(mask.sum()), lensHitCount=int(((lens_hits > 0) & (mask == 1)).sum()),
                          afterGlassHitCount=int(((hit_post > 0) & (mask == 1)).sum()), samples=rows)
            if time == 42 and weather == "noon":
                old = next(x for x in closure["views"] if x["view"] == view)
                if abs(old["actualLeafCutouts"] - previous.mean()) > 1e-7:
                    raise ValueError("Original direct cutout field changed")
                target = np.array([ref[f"{view}/{i}"] for i in range(len(counts))])
                for i, row in enumerate(rows):
                    row["cycles"] = target[i]
                result.update(cyclesMean=float(target.mean()),
                              originalBias=float((previous - target).sum() / target.sum()),
                              originalAbsoluteError=float(abs(previous - target).sum() / target.sum()),
                              tintedBias=float((tinted - target).sum() / target.sum()),
                              tintedAbsoluteError=float(abs(tinted - target).sum() / target.sum()))
            output.append(result)
    data = dict(source=donor["provenance"]["commit"], mesh=shape["id"], material=key,
                triangles=len(verts)//3, geometrySHA256=digest, manifestSHA256=receipt["sourceManifestSHA256"],
                opacity=mat["opacity"], cases=output)
    args.out.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ["registered", "donors", "receipt", "hits", "evidence", "out"]:
        parser.add_argument(key, type=Path)
    main(parser.parse_args())
