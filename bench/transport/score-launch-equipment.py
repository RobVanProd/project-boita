"""Compare the same launch and cameras from two ordinary full-asset hardware builds."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
for name in ("before", "after", "published"):
    parser.add_argument(name, type=Path)
parser.add_argument(
    "--first-fit",
    type=Path,
    help="Show the earlier native hardware fit alongside both registered sources",
)
args = parser.parse_args()
args.published.mkdir(parents=True, exist_ok=True)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load(folder):
    return json.loads((folder / "holdouts.json").read_text())


def same(a, b, title):
    if a != b:
        raise ValueError("Registration mismatch: " + title)


previous, current = load(args.before), load(args.after)
same(previous["recipe"], current["recipe"], "camera recipe")
out = {
    "recipe": previous["recipe"],
    "bundle": [previous["bundle"], current["bundle"]],
    "still": {},
    "timing": {},
}
for name, section in [
    ("V4-noon", "standard"),
    ("launch", "poses"),
    ("stern-quarter", "poses"),
    ("engine-quarter", "poses"),
]:
    lhs, rhs = (r[section][name] for r in (previous, current))
    for key in (
        "backend",
        "seed",
        "outputResolution",
        "time",
        "weather",
        "quality",
        "adapter",
    ):
        same(lhs["diagnostics"][key], rhs["diagnostics"][key], name + " " + key)
    if section == "poses":
        for key in (
            "camera",
            "eye",
            "target",
            "projection",
            "sun",
            "wind",
            "exposure",
            "toneMapping",
            "sky",
            "wetness",
        ):
            same(lhs[key], rhs[key], name + " " + key)
    else:
        for key in ("hull", "eye", "projection"):
            same(lhs["launch"][key], rhs["launch"][key], name + " " + key)
        out["rigid"] = {
            key: data["launch"]["rigid"]
            for key, data in [("before", lhs), ("after", rhs)]
        }
        out["adapter"] = lhs["diagnostics"]["adapter"]
        out["verification"] = {
            k: {
                p: record["diagnostics"][p]
                for p in (
                    "commit",
                    "sourceDirty",
                    "quality",
                    "time",
                    "weather",
                    "seed",
                    "backend",
                    "outputResolution",
                    "internalResolution",
                    "errors",
                    "geometryErrors",
                    "assetErrors",
                )
            }
            for k, record in [("previous", lhs), ("updated", rhs)]
        }
        same(
            len(out["rigid"]["before"]), len(out["rigid"]["after"]), "rigid draw count"
        )
        if len(out["rigid"]["after"]) != 7:
            raise ValueError("Unexpected fitted launch submissions")
    # Reuse the originally reported full-resolution crop for the default V4.
    # The other fixed cameras are shown uncropped at their 1920 x 1080 capture scale.
    crop = [815, 495, 1325, 815] if name == "V4-noon" else [0, 0, 1920, 1080]
    width, height = crop[2] - crop[0], crop[3] - crop[1]
    canvas = Image.new("RGB", (2 * width, height + 34), (29, 34, 34))
    draw = ImageDraw.Draw(canvas)
    original = []
    for i, (directory, record, title) in enumerate(
        [
            (args.before, lhs, "Previous outboard and canvas"),
            (args.after, rhs, "Shaped outboard and tensioned canvas"),
        ]
    ):
        file = directory / (name + ".png")
        same(sha(file), record["sha256"], str(file))
        frame = Image.open(file).convert("RGB")
        same(frame.size, (1920, 1080), name + " dimensions")
        pixels = frame.crop(crop)
        original.append(np.asarray(pixels, dtype=np.int16))
        canvas.paste(pixels, (width * i, 34))
        draw.text(
            (width * i + 10, 7),
            title,
            font=ImageFont.load_default(size=18),
            fill="white",
        )
    canvas.save(
        args.published / (name + ".jpg"), quality=91, subsampling=0, optimize=True
    )
    out["still"][name] = {
        "crop": crop,
        "previousPng": lhs["sha256"],
        "currentPng": rhs["sha256"],
        "meanAbsoluteDisplayCodeDifference": np.abs(original[1] - original[0])
        .mean()
        .item(),
    }
if args.first_fit:
    trial = load(args.first_fit)
    same(trial["recipe"], current["recipe"], "initial fit")
    views = [
        (args.before, previous, "Previous"),
        (args.first_fit, trial, "Initial hardware fit"),
        (args.after, current, "Selected finish"),
    ]
    sheet = Image.new("RGB", (3 * 510, 32 + 320 + 420), (29, 34, 34))
    draw = ImageDraw.Draw(sheet)
    for i, (directory, record, label) in enumerate(views):
        draw.text(
            (510 * i + 9, 6), label, font=ImageFont.load_default(size=18), fill="white"
        )
        for id, section, crop, y, height in [
            ("V4-noon", "standard", (815, 495, 1325, 815), 32, 320),
            ("engine-quarter", "poses", (605, 115, 1370, 745), 352, 420),
        ]:
            path = directory / (id + ".png")
            same(sha(path), record[section][id]["sha256"], "three-way " + id)
            tile = (
                Image.open(path)
                .convert("RGB")
                .crop(crop)
                .resize((510, height), Image.Resampling.LANCZOS)
            )
            sheet.paste(tile, (i * 510, y))
    sheet.save(args.published / "hardware-study.jpg", quality=93, subsampling=0)
    out["firstFitBundle"] = trial["bundle"]
for variant, run in [("previous", previous), ("current", current)]:
    out["timing"][variant] = {}
    for name, record in run["motion"].items():
        if name == "stern-turn":
            time, sim, heading = np.array(record["samples"]).T[:3]
            extra = {
                "simulationStart": sim[0].item(),
                "simulationEnd": sim[-1].item(),
                "headingSweepDegrees": np.rad2deg(np.ptp(np.unwrap(heading))).item(),
            }
        else:
            time = np.array(record["times"])
            extra = {"simulationEnd": record["simulationEnd"]}
        steps = np.diff(time)
        out["timing"][variant][name] = {
            "intervals": len(steps),
            "medianMs": np.median(steps).item(),
            "p95Ms": np.percentile(steps, 95).item(),
            "maxMs": max(steps).item(),
            **extra,
        }
turn = current["motion"]["stern-turn"]
source = args.after / "stern-turn.webm"
same(sha(source), turn["sha256"], "native stern movie")
if out["timing"]["current"]["stern-turn"]["headingSweepDegrees"] < 35:
    raise ValueError("The fixed stern window missed the turn")
subprocess.run(
    [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(source),
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-preset",
        "fast",
        "-crf",
        "20",
        "-fps_mode",
        "vfr",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(args.published / "stern-turn.mp4"),
    ],
    check=True,
)
out["sternMovie"] = {
    "sourceSha256": turn["sha256"],
    "mp4Sha256": sha(args.published / "stern-turn.mp4"),
    "nativeResolution": turn["resolution"],
    "timing": "Camera observations and elapsed time are samples at requestAnimationFrame. MediaRecorder timestamps are preserved on a variable-rate encode.",
}
motion = {v: r["motion"] for v, r in [("previous", previous), ("current", current)]}
(args.published / "timing.json").write_text(
    json.dumps(motion, separators=(",", ":")) + "\n"
)
(args.published / "summary.json").write_text(json.dumps(out, indent=2) + "\n")
print(json.dumps(out["timing"], indent=2))
