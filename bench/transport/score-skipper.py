"""Verify the registered launch comparisons and export their native crops and motion receipt."""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
for name in ("prior", "close_prior", "candidate", "output"):
    parser.add_argument(name, type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
read = lambda path: json.loads((path / "holdouts.json").read_text(encoding="utf-8-sig"))
reports = [read(path) for path in (args.prior, args.close_prior, args.candidate)]
original, close, now = reports
if original["bundle"] != close["bundle"] or now["bundle"] == close["bundle"]:
    raise ValueError("Check original and candidate bundle attribution")
if close["recipe"] != now["recipe"]:
    raise ValueError("Camera recipe changed")
out = {"baselineBundle": original["bundle"], "candidateBundle": now["bundle"], "poses": {}}
font = ImageFont.load_default(size=20)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def photograph(folder, report, section, name):
    path = folder / f"{name}.png"
    if digest(path) != report[section][name]["sha256"]:
        raise ValueError(f"Capture hash changed for {path}")
    image = Image.open(path).convert("RGB")
    if image.size != (1920, 1080):
        raise ValueError(str(image.size))
    return image


def save_pair(before, after, label, file, crop=None):
    # Crop bounds stay identical on the two halves.
    columns = []
    for image in [before, after]:
        region = image.crop(crop) if crop else image
        region = region.copy()
        region.thumbnail((780, 610), Image.Resampling.LANCZOS)
        columns.append(region)
    w, h = columns[0].size
    sheet = Image.new("RGB", (w * 2 + 3, h + 36), "#172023")
    draw = ImageDraw.Draw(sheet)
    for j, (frame, title) in enumerate(zip(columns, ["Previous", "Candidate"])):
        x = j * (w + 3)
        sheet.paste(frame, (x, 36))
        draw.text((x + 10, 5), f"{title} · {label}", font=font, fill="white")
    sheet.save(args.output / file, quality=94, subsampling=0)


for name, label in [
    ("stern-quarter", "ordinary stern quarter"),
    ("operator-quarter", "seated skipper at noon"),
    ("operator-helm", "helm and hands at noon"),
    ("operator-quarter-overcast", "seated skipper in overcast light"),
]:
    folder, base = (args.prior, original) if name == "stern-quarter" else (args.close_prior, close)
    old, new = base["poses"][name], now["poses"][name]
    for key in ("camera", "projection", "sun", "sky", "exposure", "wind", "wetness", "outputSpace", "toneMapping"):
        if old[key] != new[key]:
            raise ValueError(f"Mismatch in {name} {key}")
    for info in (old["diagnostics"], new["diagnostics"]):
        if info["backend"] != "webgpu" or info["adapter"]["architecture"] != "rdna-3" or info["time"] != 42:
            raise ValueError("Unexpected production settings")
        if sum(a.get("count", 0) for a in info["assets"] if a["id"].startswith("city-sample-city")) != 10:
            raise ValueError("Full City fleet is missing")
    a = photograph(folder, base, "poses", name)
    b = photograph(args.candidate, now, "poses", name)
    save_pair(a, b, label, name + ".jpg")
    native_crop = (730, 305, 1120, 625) if name == "stern-quarter" else (580, 90, 1300, 730)
    save_pair(a, b, label + " crop", name + "-detail.jpg", native_crop)
    out["poses"][name] = {
        "before": old["sha256"], "after": new["sha256"], "crop": native_crop,
        "submissions": {
            stage: {key: state["diagnostics"][key] for key in ("drawCalls", "renderPassCalls", "triangles")}
            for stage, state in [("before",old),("after",new)]
        },
    }
for key in ("hull", "eye", "projection", "rigid"):
    if original["standard"]["V4-noon"]["launch"][key] != now["standard"]["V4-noon"]["launch"][key]:
        raise ValueError("V4 physical registration changed: " + key)

out["turn"] = {}
for label, directory, receipt in [("before", args.prior, original), ("after", args.candidate, now)]:
    turn = receipt["motion"]["stern-turn"]
    if digest(directory / "stern-turn.webm") != turn["sha256"]:
        raise ValueError("Motion file changed")
    samples = np.asarray(turn["samples"])
    deltas = np.diff(samples[:, 0])
    out["turn"][label] = {
        "sha256": turn["sha256"], "samples": len(samples),
        "simulatedSeconds": [float(samples[0, 1]), float(samples[-1, 1])],
        "degrees": float(np.degrees(np.ptp(np.unwrap(samples[:, 2])))),
        "callbackMs": {f"p{p}": round(float(np.percentile(deltas,p)),2) for p in (50,95,99)},
    }
playable = args.output / "stern-turn.mp4"
subprocess.run([
    "ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(args.candidate/"stern-turn.webm"),
    "-an","-c:v","libx264","-crf","20","-preset","medium","-pix_fmt","yuv420p",
    "-fps_mode","vfr","-movflags","+faststart",str(playable)
],check=True)
probe = subprocess.check_output([
    "ffprobe","-v","error","-show_entries","stream=width,height,duration,nb_frames","-of","json",str(playable)
])
stream = json.loads(probe)["streams"][0]
out["playableRecording"] = {
    "sha256":digest(playable), "resolution":[stream["width"],stream["height"]],
    "encodedFrames":int(stream["nb_frames"]), "durationSeconds":float(stream["duration"])
}
(args.output / "registration.json").write_text(json.dumps(out, indent=2) + "\n")
