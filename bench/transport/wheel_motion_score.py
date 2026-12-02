"""Compare single-sample reflection error during motion against each 4x4 supersampled control."""
import argparse
import json
from pathlib import Path

import numpy as np
from compare import raw_file
from vehicle_reflection_rays import opaque_bvh, unit


def erode(mask):
    inner = mask.copy()
    for axis in (0, 1):
        for step in (-1, 1):
            inner &= np.roll(mask, step, axis)
    inner[[0, -1], :] = False
    inner[:, [0, -1]] = False
    return inner


def evaluate(fixture, folders):
    controls = [json.loads((folder / "capture.json").read_text()) for folder in folders]
    for key in ("geometry", "poses", "projection", "speed", "frames", "width", "height", "weather", "time"):
        if controls[0][key] != controls[1][key]:
            raise ValueError("Control mismatch: " + key)
    control = controls[0]
    w, h = control["width"], control["height"]
    scene = json.loads((fixture / "scene.json").read_text(encoding="utf-8-sig"))
    ids = [i for i, m in enumerate(scene["materials"]) if "_m_veh_rim" in m["name"]]
    bvh, mesh_buffer, material_ids = opaque_bvh(fixture, scene)
    projection = np.array(control["projection"]).reshape(4, 4).T
    y, x = np.mgrid[:h, :w]
    direction = unit(np.stack((((x.ravel() + .5) / w * 2 - 1) / projection[0, 0],
                               (1 - (y.ravel() + .5) / h * 2) / projection[1, 1],
                               -np.ones(w*h)), axis=-1))
    masks = []
    for pose in control["poses"]:
        camera = np.array(pose).reshape(4, 4).T
        rays = np.ascontiguousarray(direction @ camera[:3, :3].T, dtype="f")
        origins = np.broadcast_to(camera[:3, 3], rays.shape).astype("f")
        hit = bvh.run(origins, rays, output=1)
        mask = (hit["geomID"] >= 0) & np.isin(material_ids[hit["primID"].clip(min=0)],ids)
        masks.append(erode(mask.reshape(h,w)))
    mask = np.stack(masks)
    results = {}
    frames = [[np.stack([raw_file(folder / f"{scale}x-{i}.f32",w,h) for i in range(control["frames"])])
               for scale in (1,4)] for folder in folders]
    for reference,(_,high) in zip(folders,frames):
        results[reference.name] = {}
        for folder, (low,_) in zip(folders,frames):
            residual = low-high
            pairs = mask[1:] & mask[:-1]
            signal = np.mean(high[mask]**2)**.5
            results[reference.name][folder.name] = {
                "relativeSpatialRMS":float(np.mean(residual[mask]**2)**.5/signal),
                "frameDifferenceErrorOverMeanSignalRMS":float(np.mean(np.diff(residual,axis=0)[pairs]**2)**.5/signal),
                "pixels":int(mask.sum()), "successivePixelPairs":int(pairs.sum())
            }
    return {"sha256":[c["sha256"] for c in controls], "fourByFourReference":results}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("fixture","control","candidate","out"):
        p.add_argument(key,type=Path)
    args = p.parse_args()
    args.out.write_text(json.dumps(evaluate(args.fixture,[args.control,args.candidate]),indent=2))
