"""Fail closed if a later diagnostic snapshot does not use the exact exported BVH inputs."""

import hashlib, json
from pathlib import Path
import numpy as np


def verify(scene_dir, readback):
    a = json.loads((Path(scene_dir) / "scene.json").read_text(encoding="utf-8-sig"))
    b = json.loads((Path(readback) / "fixture-signature.json").read_text(encoding="utf-8-sig"))
    data = (Path(scene_dir) / "geometry.bin").read_bytes()
    digest = hashlib.sha256()
    for m in a["meshes"]:
        for name in ("position", "normal", "uv", "color", "bend", "tangent"):
            attr = m["attributes"].get(name)
            if attr:
                digest.update(data[attr["offset"] : attr["offset"] + attr["length"] * 4])
    if digest.hexdigest() != b["geometrySHA256"]:
        raise ValueError("Mismatched frozen triangle / normal / UV / color / foliage inputs")
    if (
        a["lighting"]["weather"] != b["weather"]
        or not np.array_equal(a["camera"]["world"], b["camera"])
        or not np.array_equal(a["camera"]["projection"], b["projection"])
    ):
        raise ValueError("Mismatched physical camera or sky state")
    if [[m["name"], m["material"], m["triangles"]] for m in a["audit"]["selected"]] != b[
        "materialRoster"
    ]:
        raise ValueError("Mismatched material assignment")
    if "materialInputs" in b:
        for mesh, mid in zip(a["meshes"], b["meshMaterials"], strict=True):
            record = a["materials"][mesh["material"]]
            live = b["materialInputs"][mid]
            for key, v in live.items():
                if key == "maps":
                    for slot, t in v.items():
                        ix = record["maps"][slot]
                        if (t is None) != (ix is None):
                            raise ValueError("Mismatched texture slot " + record["name"] + ":" + slot)
                        if t is not None and any(a["textures"][ix][k] != val for k, val in t.items()):
                            raise ValueError(
                                "Mismatched texture transform/space " + record["name"] + ":" + slot
                            )
                elif record[key] != v:
                    raise ValueError("Mismatched intrinsic material " + record["name"] + ":" + key)
    return digest.hexdigest()


if __name__ == "__main__":
    import sys

    print(verify(Path(sys.argv[1]), Path(sys.argv[2])))
