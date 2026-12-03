from pathlib import Path
import io
from contextlib import redirect_stdout
import gzip
import hashlib
import json
import os
import runpy
import subprocess
from zipfile import ZipFile

import numpy as np
from PIL import Image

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


def display_opaque(linear_rgb, exposure):
    """Apply the pinned Three.js ACES and sRGB transfer to the raw opaque output."""
    aces_input = np.array([
        [0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777],
    ])
    aces_output = np.array([
        [1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602],
    ])
    aces = (linear_rgb * exposure / 0.6) @ aces_input.T
    fitted = (aces * (aces + 0.0245786) - 0.000090537) / (aces * (0.983729 * (aces + 0.432951)) + 0.238081)
    linear = np.clip(fitted @ aces_output.T, 0, 1)
    srgb = np.where(linear <= 0.0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - 0.055)
    return np.rint(srgb * 255).astype(np.uint8)


def screen_metrics(rgb):
    display_luma = rgb @ luma
    return {
        "medianLuma": float(np.median(display_luma)),
        "p99Luma": float(np.quantile(display_luma, 0.99)),
        "uniformlyAtLeast": {str(code): int(np.count_nonzero(np.all(rgb >= code, axis=1))) for code in (200, 230, 245)},
    }


archive = Path("docs/media/hero-paint/native-surface-reads.zip")
with ZipFile(archive) as captures:
    capture = json.loads(captures.read("control/capture.json"))
    night = capture["cases"][0]
    count = night["paintCount"]
    points = np.array(night["xy"][:count])
    assert night["name"] == "night" and count == len(frame["direct"]) == 1680
    assert np.array_equal(points, frame["fixture"]["pixels"])

    def read_opaque(channel):
        data = gzip.decompress(captures.read(f"control/night-{channel}.f32.gz"))
        return np.frombuffer(data, dtype="<f4").reshape(-1, 4)[:, :3].astype(float)

    raw_opaque = read_opaque("beauty-opaque")
    headlamp = read_opaque("direct") - read_opaque("no-follower")
    remaining = raw_opaque[:count] - headlamp[:count]
    assert np.array_equal(headlamp[:count], frame["direct"]) and float(remaining.min()) >= 0
    x, y = points.mean(axis=0)
    offset = [round(x - 270), round(y - 90)]
    crop = np.asarray(Image.open(io.BytesIO(captures.read("control/night-crop.png"))).convert("RGB"))
    px, py = (points - offset).T
    delivered = crop[py, px]

exposure = night["exposure"]
exposure_controls = {}
for value in (exposure, 0.85, 0.7, 0.5, 0.35, 0.25, 0.15):
    codes = display_opaque(raw_opaque, value)
    exposure_controls[str(value)] = {"rearPaint": screen_metrics(codes[:count]), "road": screen_metrics(codes[count:])}
recomposition = {
    "nativeSource": capture["source"],
    "nativeBundle": capture["bundle"],
    "nativeArchiveSha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
    "scope": "Only the isolated following headlamp return on the 1,680 paint samples changes. The projection starts from the opaque buffers and does not include subsequent temporal resolve, airlight, bloom or other postprocessing.",
    "paintSamples": count,
    "adjacentRoadSamples": len(raw_opaque) - count,
    "deliveredCrop": screen_metrics(delivered),
    "opaqueExposureControls": exposure_controls,
    "coatingRecompositions": {},
}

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
    recomposition["coatingRecompositions"][table.stem] = {
        "materialSha256": summary[table.stem]["sha256"],
        "rearPaint": screen_metrics(display_opaque(remaining + image, exposure)),
    }
(root / "rgl-opaque-recomposition.json").write_text(json.dumps(recomposition, indent=2) + "\n", encoding="utf8")
(root / "rgl-results.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf8")
for name, data in summary.items():
    print(name, data["relativeMeanReturn"], data["normalizedReciprocityError"], data["angles"])
