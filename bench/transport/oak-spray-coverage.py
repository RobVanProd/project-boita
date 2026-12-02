"""Compare released spray registration and alpha sampling at the locked backlit camera."""

import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image
from exr import read_exr

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen", type=Path)
p.add_argument("matched", type=Path)
p.add_argument("output", type=Path)
p.add_argument("--blender", default=os.getenv("BLENDER_BIN") or shutil.which("blender"), required=False)
p.add_argument("--threads", type=int, default=3)
a = p.parse_args()
if not a.blender:
    p.error("Pass --blender or put Blender on PATH")
case = a.frozen / "back"
spec = json.loads((case / "scene.json").read_text(encoding="utf8"))
leaf = spec["materials"][spec["meshes"][1]["material"]]
slot = leaf["maps"]["map"]
atlas = spec["textures"][slot]
assert atlas["source"].endswith("/vegetation/station-oak/sprigs.png") and atlas["flipY"]
assert atlas["matrix"] == [1, 0, 0, 0, 1, 0, 0, 0, 1]
source = np.asarray(Image.open("public/assets/vegetation/station-oak/sprigs.png").convert("RGBA"))
export = Image.open(case / atlas["filename"]).convert("RGBA")
alpha = np.asarray(export)[..., 3]
mismatch = np.count_nonzero(alpha != source[..., 3])
if mismatch:
    raise ValueError(f"Exported source alpha differs in {mismatch} texels")

def color(path):
    return np.fromfile(path, "<f4").reshape(180, 320, 4)[..., :3]

native = (color(a.matched / "back/mid-albedo.f32") != color(a.matched / "back/mid-without-leaves.f32")).any(-1)

def measure(path):
    ids = read_exr(path)["transport.Material Index.X"] == 2
    return {
        "identifiedPixels": int(ids.sum()),
        "jointWithNative": int(np.count_nonzero(ids & native)),
        "maskIoU": float(np.count_nonzero(ids & native) / np.count_nonzero(ids | native)),
    }

out = {
    "view": "back", "nativeFoliagePixels": int(native.sum()), "alphaTest": leaf["alphaTest"],
    "dimensions": list(export.size), "differingExportedAlphaTexels": int(mismatch),
    "original": measure(case / "cycles-17/reference.exr"),
}
for mode in ("invertedV", "fixedMip2Alpha"):
    study = a.matched / ("spray-" + mode)
    fixture = study / "fixture"
    fixture.mkdir(parents=True, exist_ok=True)
    s = json.loads((case / "scene.json").read_text(encoding="utf8"))
    if mode == "invertedV":
        s["textures"][slot]["flipY"] = False
    (fixture / "scene.json").write_text(json.dumps(s), encoding="utf8")
    for name in ["geometry.bin", *(t["filename"] for t in s["textures"])]:
        target = fixture / name
        if mode == "fixedMip2Alpha" and name == atlas["filename"]:
            # Preaverage just alpha over 4x4 texel footprints and reconstruct it bilinearly.
            coarse = export.getchannel("A").resize((export.width // 4, export.height // 4), Image.Resampling.BOX)
            candidate = export.copy()
            candidate.putalpha(coarse.resize(export.size, Image.Resampling.BILINEAR))
            candidate.save(target)
        elif not target.exists():
            try:
                os.link(case / name, target)
            except OSError:
                shutil.copyfile(case / name, target)
    with (study / "blender.log").open("w", encoding="utf8") as log:
        subprocess.run([a.blender, "-b", "-t", str(a.threads), "--python-exit-code", "1", "-P",
            str(Path(__file__).with_name("cycles_reference.py").resolve()), "--", str(fixture),
            "--output", str(study), "--seed", "17", "--samples", "64", "--threads", str(a.threads),
            "--bounces", "8", "--cloud-spatial"], stdout=log, stderr=subprocess.STDOUT, check=True)
    out[mode] = measure(study / "reference.exr")
a.output.parent.mkdir(parents=True, exist_ok=True)
a.output.write_text(json.dumps(out, indent=2) + "\n", encoding="utf8")
print(json.dumps(out, indent=2))
