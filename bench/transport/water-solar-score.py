"""Measure native water shadow visibility against registered disc rays."""
from pathlib import Path
import argparse
import hashlib
import json

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def compare(native, cpu, crop, condition):
    samples = cpu["conditions"][condition]["finiteSun"]
    offsets = np.array(samples["offsets"])
    rows = samples["rows"]
    pixels = np.array([r["origin"] for r in rows])
    rays = np.array([[point["disc"] for point in r["values"]] for r in rows])
    reference = rays[:, :, 1]
    boundary = (reference > 0.05) & (reference < 0.95)
    assert boundary.any()
    result = {
        "rows": len(rows),
        "discDegreesRadius": float(np.degrees(samples["radiusRadians"])),
        "traceSampleCounts": samples["directionCounts"],
        "traceConvergence": float(np.mean(np.abs(rays[:, :, 0] - reference))),
        "traceBoundaryConvergence": float(np.mean(np.abs(rays[:, :, 0] - reference)[boundary])),
        "referenceWidthPx": float(np.median(np.sum((reference > .1) & (reference < .9), axis=1))),
        "referenceMeanByOffset": reference.mean(axis=0).tolist(),
        "offsets": offsets.tolist(),
    }
    regions = {}
    for label in ("stock", "solar"):
        layer = native / f"{condition}-{label}.f32"
        rgba = np.fromfile(layer, dtype="<f4").reshape(crop["height"], crop["width"], 4)
        x = pixels[:, 0, None] + offsets[None, :] - crop["x"]
        y = pixels[:, 1, None] - crop["y"]
        if min(x.min(), y.min()) < 0 or x.max() >= crop["width"] or y.max() >= crop["height"]:
            raise ValueError(f"Capture crop excludes registered samples in {condition}")
        rgb = rgba[y, x, :3]
        if not np.isfinite(rgb).all() or np.max(np.abs(rgb - rgb[:, :, :1])) > 0.003:
            raise ValueError(f"Expected registered grayscale water visibility in {condition}/{label}")
        rendered = rgb[:, :, 0]
        if rendered.min() > .25 or rendered.max() < .75:
            raise ValueError(f"Missing dark or clear control in {condition}/{label}")
        error = np.abs(rendered - reference)
        regions[label] = {
            "meanAbs": float(error.mean()),
            "meanAbsAtDiscBoundary": float(error[boundary].mean()),
            "meanBias": float((rendered - reference).mean()),
            "widthPx": float(np.median(np.sum((rendered > .1) & (rendered < .9), axis=1))),
            "meanByOffset": rendered.mean(axis=0).tolist(),
            "sha256": digest(layer),
        }
    return {**result, "modes": regions}


def figure(native, output, scopes):
    view = Image.new("RGB", (1056, 692), "#172022")
    draw = ImageDraw.Draw(view)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 17)
    title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 25)
    draw.text((20, 12), "Shadow across the sun glitter", fill="#eff4f3", font=title)
    for x, label in [(12, "Production cascade filter"), (538, "Finite-sun trial")]:
        draw.text((x, 51), label, fill="#dce7e4", font=font)
    for j, key in enumerate(scopes):
        for i, label in enumerate(("stock", "solar")):
            with Image.open(native / f"{key}-{label}.png") as picture:
                frame = picture.crop((540, 645, 1380, 1072)).resize((506, 257), Image.Resampling.LANCZOS)
            x, y = 12 + 526 * i, 81 + 295 * j
            view.paste(frame, (x, y))
            score = scopes[key]["modes"][label]
            mae = score["meanAbsAtDiscBoundary"]
            draw.text((x, y + 265), f"{key.capitalize()} · Boundary visibility error {mae:.3f}", font=font, fill="#dce7e4")
    view.save(output / "solar-shadow-comparison.jpg", quality=94)


def main():
    parser = argparse.ArgumentParser()
    for directory in ("native", "oracle", "output"):
        parser.add_argument(directory, type=Path)
    args = parser.parse_args()
    cpu = json.loads((args.oracle / "ray-check.json").read_text())
    native = json.loads((args.native / "capture.json").read_text())
    scopes = {}
    for condition in {row["condition"] for row in native["cases"]}:
        entries = [row for row in native["cases"] if row["condition"] == condition]
        assert {row["label"] for row in entries} == {"stock", "solar"}
        assert all(entries[0][key] == entries[1][key] for key in ("camera", "projection", "sun", "time", "bundle"))
        assert np.max(np.abs(np.asarray(entries[0]["sun"]) - cpu["conditions"][condition]["sun"])) < 1e-12
        scopes[condition] = compare(args.native, cpu, native["crop"], condition)
    args.output.mkdir(parents=True, exist_ok=True)
    summary = {"native": native, "cpuSource": cpu["source"], "conditions": dict(sorted(scopes.items()))}
    (args.output / "solar-shadow-comparison.json").write_text(json.dumps(summary, indent=2) + "\n")
    figure(args.native, args.output, summary["conditions"])
    for name, details in summary["conditions"].items():
        print(name, {m: {k: v for k, v in stat.items() if k not in {"meanByOffset", "sha256"}}
                     for m, stat in details["modes"].items()})


if __name__ == "__main__":
    main()
