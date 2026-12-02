"""Publish the same-pose cabin sweep and its frame and eye receipts."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

p = argparse.ArgumentParser()
p.add_argument("native", type=Path)
p.add_argument("dest", type=Path)
args = p.parse_args()
meta = json.loads((args.native / "sweep.json").read_text())
poses = [meta["variants"][name]["eyes"] for name in ("street", "candidate")]
if poses[0] != poses[1] or len(poses[0]) != 90:
    raise ValueError("Fixed camera paths differ")
cap = json.loads((args.native / "capture.json").read_text())
args.dest.mkdir(exist_ok=True, parents=True)
w, h = meta["width"], meta["height"]
cmd = [
    "ffmpeg",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "rawvideo",
    "-pixel_format",
    "rgb24",
    "-video_size",
    f"{2 * w}x{h + 32}",
    "-framerate",
    "30",
    "-i",
    "pipe:0",
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    str(args.dest / "cabin-replay.mp4"),
]
proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
font = ImageFont.load_default(size=18)
digests = [hashlib.sha256(), hashlib.sha256()]
previous = [None, None]
changes = [[], []]
for frame in range(len(poses[0])):
    sheet = Image.new("RGB", (2 * w, h + 32), (24, 30, 32))
    draw = ImageDraw.Draw(sheet)
    for ix, (name, title) in enumerate(
        (
            ("street", "Original street shadows"),
            ("candidate", "Distance-filtered cabin shadows"),
        )
    ):
        source = args.native / "sweep" / name / f"{frame:03}.webp"
        digests[ix].update(source.read_bytes())
        im = Image.open(source).convert("RGB")
        sheet.paste(im, (ix * w, 32))
        draw.text((ix * w + 10, 5), title, font=font, fill="white")
        luma = np.asarray(im).astype(np.float32) @ np.array(
            [0.2126, 0.7152, 0.0722], dtype=np.float32
        )
        if previous[ix] is not None:
            changes[ix].append(float(np.mean(abs(luma - previous[ix]))))
        previous[ix] = luma
    proc.stdin.write(sheet.tobytes())
proc.stdin.close()
if proc.wait() != 0:
    raise RuntimeError("FFmpeg could not encode the cabin replay")
out = {k: meta[k] for k in ("width", "height", "simulationTime", "rate")}
out.update(
    {
        "bundle": cap["bundle"],
        "adapter": cap["info"]["adapter"],
        "identicalPoses": len(poses[0]),
        "stationaryFrames": 30,
        "eyeSHA256": hashlib.sha256(
            json.dumps(poses[0], separators=(",", ":")).encode()
        ).hexdigest(),
        "poses": poses[0],
        "variants": {},
    }
)
for ix, name in enumerate(("street", "candidate")):
    out["variants"][name] = {
        "webpSequenceSHA256": digests[ix].hexdigest(),
        "stationaryMeanAbsoluteDeltaInDisplayCodes": float(np.mean(changes[ix][:29])),
        "movingMeanAbsoluteDeltaInDisplayCodes": float(np.mean(changes[ix][29:])),
    }
out["videoSHA256"] = hashlib.sha256(
    (args.dest / "cabin-replay.mp4").read_bytes()
).hexdigest()
(args.dest / "cabin-replay.json").write_text(json.dumps(out, indent=2) + "\n")
