"""Compare geometry, non-emission buffers and recovered channel coverage of privately owned GLBs."""

import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import runpy
import sys

import numpy as np
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
for name in ["control", "corrected", "output"]:
    parser.add_argument(name, type=Path)
args = parser.parse_args()
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
read = runpy.run_path(
    str(
        Path(__file__).resolve().parents[2]
        / "scripts/import-city-vehicles-materials.py"
    )
)["read_glb"]


def load(path):
    doc, data = read(path)
    payloads = [
        bytes(data[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]])
        for v in doc["bufferViews"]
    ]
    image = next(
        i for i in doc["images"] if i.get("name") == "Vehicle Emissive UDIM atlas"
    )["bufferView"]
    return doc, payloads, image


result = []
for old in sorted(args.control.glob("city-??.glb")):
    new = args.corrected / old.name
    a, av, ai = load(old)
    b, bv, bi = load(new)
    assert ai == bi and len(av) == len(bv)
    assert all(x == y for k, (x, y) in enumerate(zip(av, bv)) if k != ai)
    for key in (
        "accessors",
        "nodes",
        "scenes",
        "meshes",
        "textures",
        "images",
        "skins",
        "animations",
    ):
        assert a.get(key) == b.get(key)
    mats_a = a["materials"]
    mats_b = b["materials"]
    affected = []
    for x, y in zip(mats_a, mats_b, strict=True):
        extra = y.get("extras", {})
        if "biotaLampMask" in extra:
            affected.append(
                {"material": y["name"], "color": extra.pop("biotaLampMask")}
            )
        assert x == y
    im_a = np.asarray(Image.open(BytesIO(av[ai])).convert("RGB"))
    im_b = np.asarray(Image.open(BytesIO(bv[bi])))
    assert im_b.shape[-1] == 4 and np.array_equal(im_a, im_b[:, :, :3])
    alpha = im_b[:, :, 3]
    result.append(
        {
            "model": old.stem,
            "before": hashlib.sha256(old.read_bytes()).hexdigest(),
            "after": hashlib.sha256(new.read_bytes()).hexdigest(),
            "bytes": new.stat().st_size,
            "identicalNonEmissionBufferViews": len(av) - 1,
            "accessors": len(a["accessors"]),
            "materials": affected,
            "unchangedRGBValues": im_a.size,
            "alphaNonzero": int(np.count_nonzero(alpha)),
            "alphaTexels": int(alpha.size),
        }
    )
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(result, indent=2) + "\n")
