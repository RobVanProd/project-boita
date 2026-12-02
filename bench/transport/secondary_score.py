"""Compare matched camera-interior regions across secondary-surround / sample-budget controls."""

import argparse
import json
from pathlib import Path

import numpy as np

from exr import layer_rgb, read_exr
from compare import raw_file, statistics

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("fixture", type=Path)
p.add_argument("reference", type=Path, help="Directory containing 17/reference.exr and 83/reference.exr")
p.add_argument(
    "control",
    type=Path,
    nargs="+",
    help="Secondary guard or independent high-spp border renders; latter must cover the full selected ROI",
)
p.add_argument("--runtime", type=Path)
p.add_argument("--output", type=Path, required=True)
p.add_argument("--rim-only", action="store_true")
args = p.parse_args()
scene = json.loads((args.fixture / "scene.json").read_text(encoding="utf-8-sig"))


def pair(directory):
    return [read_exr(directory / str(seed) / "reference.exr") for seed in (17, 83)]


base = pair(args.reference)
control = [pair(c) for c in args.control]
roi_id = base[0]["transport.Material Index.X"].round().astype(int)
h, w = roi_id.shape
interior = np.ones((h, w), dtype=bool)
for axis in (0, 1):
    for step in (1, -1):
        interior &= roi_id == np.roll(roi_id, step, axis)
interior[[0, -1], :] = False
interior[:, [0, -1]] = False


def mask_material(part):
    return np.isin(roi_id, [m["id"] + 1 for m in scene["materials"] if part in m["name"]]) & interior


masks = {
    "primary": (roi_id > 0) & interior,
    "pavement": mask_material("asphalt"),
    "body": mask_material("vehTruck_vehicle04_1_m_veh_carpaint"),
    "rims": mask_material("m_veh_rim"),
}
if args.rim_only:
    masks = {"rims": masks["rims"]}
base_a, base_b = [layer_rgb(r, "Combined") for r in base]
controls = [np.zeros_like(base_a) for _ in range(2)]
present = np.zeros((h, w), dtype=bool)
primary_mismatch = 0
for source, path in zip(control, args.control):
    metadata = json.loads((path / "17/render.json").read_text())
    box = metadata.get("cropPixels") or [0, 0, w, h]
    x0, y0, x1, y1 = box
    region = np.s_[y0:y1, x0:x1]
    present[region] = True
    primary_mismatch += int(
        np.count_nonzero(
            base[0]["transport.Material Index.X"][region]
            != source[0]["transport.Material Index.X"][region]
        )
    )
    for i in (0, 1):
        controls[i][region] = layer_rgb(source[i], "Combined")[region]
a, b = controls
ref = (a + b) * 0.5
baseline = (base_a + base_b) * 0.5
raw = raw_file(args.runtime, w, h) if args.runtime else None
report = {
    "width": w,
    "height": h,
    "sameSeedPrimaryMaterialIDDifferences": primary_mismatch,
    "regions": {},
}
for name, m in masks.items():
    if not m.any():
        continue
    if np.any(m & ~present):
        raise ValueError(f"Incomplete control coverage for {name}")
    d = {
        "pixels": int(m.sum()),
        "controlVsBaseline": statistics(ref, baseline, m),
        "controlRelativeMonteCarloRMSE": float(
            np.sqrt(np.mean(((a[m] - b[m]) * 0.5) ** 2) / max(1e-14, np.mean(ref[m] ** 2)))
        ),
    }
    if raw is not None:
        d["runtimeVsControl"] = statistics(raw, ref, m)
        d["runtimeVsBaseline"] = statistics(raw, baseline, m)
        d["noiseCorrectedRelativeRMSE"] = float(
            np.sqrt(
                max(0, np.mean((raw[m] - a[m]) * (raw[m] - b[m]))) / max(1e-14, np.mean(a[m] * b[m]))
            )
        )
    report["regions"][name] = d
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(report, indent=2))
for k, v in report["regions"].items():
    print(
        k,
        v["pixels"],
        round(v["controlVsBaseline"]["relativeRMSE"], 4),
        round(v["controlVsBaseline"]["relativeLuminanceBias"], 4),
        round(v["controlRelativeMonteCarloRMSE"], 4),
    )
