"""Compare first-update reflection classifications for a moving production skinned blocker."""

import argparse, csv, json, statistics
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("before", type=Path)
parser.add_argument("after", type=Path)
parser.add_argument("dest", type=Path)
a = parser.parse_args()
a.dest.mkdir(parents=True, exist_ok=True)
folders = {"bind pose": a.before, "posed triangles": a.after}
inputs = {
    label: json.loads((root / "posed-driver.json").read_text())
    for label, root in folders.items()
}
report = {
    "registrations": {
        label: json.loads((root / "capture.json").read_text())
        for label, root in folders.items()
    },
    "poses": [],
    "timing": {},
}
for label, data in inputs.items():
    cpu = data["timing"]["cpu"]
    gpu = [r["passMs"] for r in data["timing"]["gpu"]["frames"]]
    report["timing"][label] = {
        "medianCpuMs": statistics.median(cpu),
        "medianActiveGpuMs": statistics.median(gpu),
        "cpuMs": cpu,
        "activeGpuMs": gpu,
        "deliveredPosedRowBytes": data["timing"].get("posedUploadBytes", []),
        "memory": data["timing"]["stats"],
    }
plot = Image.new("RGB", (2 * 492, 4 * 184 + 44), "#20282a")
d = ImageDraw.Draw(plot)
font = ImageFont.load_default(size=19)
small = ImageFont.load_default(size=15)
for column, label in enumerate(folders):
    d.text((column * 492 + 24, 10), label.capitalize(), font=font, fill="white")
with (a.dest / "posed-driver-witnesses.csv").open("w", newline="") as f:
    w = csv.writer(f)
    w.writerow(
        [
            "pose",
            "x",
            "y",
            "band",
            "reference",
            "underlyingDonorIfSkinRemoved",
            "before",
            "after",
        ]
    )
    for idx, pair in enumerate(zip(*[data["rows"] for data in inputs.values()])):
        before, after = pair
        if before["spec"] != after["spec"]:
            raise ValueError("Different blocker registration")
        row = {"pose": before["spec"], "samples": len(before["pixels"]), "variants": {}}
        if [(p[0], p[1], p[2], p[3], p[6], p[9]) for p in before["pixels"]] != [
            (p[0], p[1], p[2], p[3], p[6], p[9]) for p in after["pixels"]
        ]:
            raise ValueError("Reference rays differ")
        for p, q in zip(before["pixels"], after["pixels"]):
            w.writerow([idx, p[0], p[1], p[2], p[6], p[9], p[4], q[4]])
        for col, (label, variant) in enumerate(zip(folders, pair)):
            pixels = variant["pixels"]
            eligible = [p for p in pixels if p[9] is True]
            false = sum(p[4] for p in eligible)
            row["variants"][label] = {
                "center": variant["groups"]["center"],
                "edge": variant["groups"]["edge"],
                "trueMovedBlockerAgainstDonor": len(eligible),
                "leakedDonorThroughSkin": false,
            }
            lo = min(p[0] for p in pixels)
            hi = max(p[0] for p in pixels)
            top = min(p[1] for p in pixels)
            bottom = max(p[1] for p in pixels)
            scale = min(455 / max(1, hi - lo), 130 / max(1, bottom - top))
            px = col * 492 + 24
            py = 44 + idx * 184
            d.text(
                (px, py),
                f"Pose {idx + 1}    {false} leaks / {len(eligible)} blocked donor rays",
                font=small,
                fill="#ece9df",
            )
            for q in pixels:
                x = px + (q[0] - lo) * scale
                y = py + 29 + (q[1] - top) * scale
                color = (
                    "#ee6656"
                    if q[4] != q[3]
                    else "#f4be54"
                    if q[9]
                    else "#62b5c7"
                    if q[4]
                    else "#4e585b"
                )
                d.ellipse((x - 1.6, y - 1.6, x + 1.6, y + 1.6), fill=color)
        report["poses"].append(row)
plot.save(a.dest / "posed-driver-rays.png")
(a.dest / "posed-driver.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps([p["variants"] for p in report["poses"]]))
