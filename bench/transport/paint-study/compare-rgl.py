from pathlib import Path
import io
from contextlib import redirect_stdout
import hashlib
import json
import os
import runpy
import subprocess

import numpy as np

root = Path("bench/results/night-calibration").resolve()
os.environ["BIOTA_PAINT_STUDY"] = str(root / "registered")
with redirect_stdout(io.StringIO()):
    frame = runpy.run_path("bench/transport/paint-study/compare.py")
normalize, dot, luma = (frame[key] for key in ("U", "dot", "Y"))
normal, source, eye = (frame[key] for key in ("geom", "L", "view"))
incident = frame["E"](normal)
tangent = normalize(np.cross(normal, [0, 1, 0]))
bitangent = np.cross(normal, tangent)


def local(direction):
    return np.column_stack([dot(direction, axis) for axis in (tangent, bitangent, normal)])


v, l = local(eye), local(source)
assert np.all(v[:, 2] > 0) and np.all(l[:, 2] > 0)
arguments = "\n".join(" ".join(f"{value:.9g}" for value in row) for row in np.column_stack([v, l])) + "\n"
summary = {}
for table in sorted(root.glob("*.bsdf")):
    result = subprocess.run([str(root / "evaluate.exe"), str(table)], input=arguments,
                            text=True, capture_output=True, check=True)
    data = np.array([[float(value) for value in line.split()[1:]] for line in result.stdout.splitlines()
                     if line.startswith("sample ")])
    assert data.shape == (1680, 6) and np.isfinite(data).all() and (data >= 0).all()
    fr = data[:, :3] / l[:, 2:3]
    reverse = data[:, 3:] / v[:, 2:3]
    image = incident * fr
    image_y = image @ luma
    native_y = frame["direct"] @ luma
    summary[table.stem] = {
        "sha256": hashlib.sha256(table.read_bytes()).hexdigest(),
        "sampleCount": len(data),
        "relativeMeanReturn": float(np.mean(image_y) / np.mean(native_y)),
        "angles": frame["intervals"](frame["theta"], image),
        "normalizedReciprocityError": float(np.sum(np.abs((fr - reverse) @ luma)) / np.sum(fr @ luma)),
        "luminance": frame["ystats"](image),
    }
(root / "rgl-results.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf8")
for name, data in summary.items():
    print(name, data["relativeMeanReturn"], data["normalizedReciprocityError"], data["angles"])
