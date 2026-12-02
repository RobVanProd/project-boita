"""Register the exact owner-facing frame, clean public V4, and clean controlled stern turn."""

import argparse, hashlib, json, subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

p = argparse.ArgumentParser()
for name in ("reported", "source", "registered", "ordinary", "out"):
    p.add_argument(name, type=Path)
a = p.parse_args()


def read(d, f):
    return json.loads((d / f).read_text())


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


public = read(a.ordinary, "ordinary.json")
old = read(a.reported, "holdouts.json")
current = read(a.registered, "holdouts.json")
selected = read(a.source, "holdouts.json")
if (
    current["bundle"] != public["bundle"]
    or public["diagnostics"]["sourceDirty"]
    or "transportFixture" in public["url"]
):
    raise ValueError("Ordinary build mismatch")
left, right = (d / "V4-noon.png" for d in (a.reported, a.ordinary))
if (
    sha(left) != "617e0a5beb6d04326610d6b8dca0768d4876d27981235a80c9b84eef03943c5b"
    or sha(right) != public["sha256"]
):
    raise ValueError("Reported source or current frame changed")
key = "V4-noon"
proof = {
    "reported": sha(left),
    "public": public["sha256"],
    "registered": current["standard"][key]["sha256"],
    "commit": public["diagnostics"]["commit"],
    "bundle": public["bundle"],
    "crop": [815, 495, 1325, 815],
    "publicRequests": public["vehicleFiles"],
    "turn": {},
}
a.out.mkdir(exist_ok=True, parents=True)
baseline = old["standard"][key]["diagnostics"]
for name in (
    "weather",
    "time",
    "seed",
    "outputResolution",
    "internalResolution",
    "quality",
    "adapter",
):
    if baseline[name] != public["diagnostics"][name]:
        raise ValueError("Original and current capture settings differ: " + name)
for view in ("launch", "stern-quarter", "engine-quarter"):
    for field in [
        "camera",
        "projection",
        "eye",
        "target",
        "sun",
        "wind",
        "exposure",
        "toneMapping",
        "sky",
        "wetness",
    ]:
        if current["poses"][view][field] != selected["poses"][view][field]:
            raise ValueError("Registered camera mismatch " + view + " " + field)
for field in ("hull", "eye", "projection", "rigid"):
    if (
        current["standard"][key]["launch"][field]
        != selected["standard"][key]["launch"][field]
    ):
        raise ValueError("Clean camera or launch differs from selected source " + field)


def compare(a, b, crop):
    x = np.asarray(Image.open(a).convert("RGB").crop(crop), dtype=np.int16)
    y = np.asarray(Image.open(b).convert("RGB").crop(crop), dtype=np.int16)
    delta = np.abs(x - y)
    return {
        "meanAbsoluteDisplayCode": float(delta.mean()),
        "peak": int(delta.max()),
        "fractionPixelsDifferent": float(np.any(delta != 0, axis=2).mean()),
    }


for label, second in [("fixture", a.registered), ("selected", a.source)]:
    proof["publicVersus" + label] = compare(
        right, second / "V4-noon.png", proof["crop"]
    )


def pair(left, right, crop, titles, out):
    w, h = crop[2] - crop[0], crop[3] - crop[1]
    image = Image.new("RGB", (2 * w, h + 32), (29, 34, 34))
    draw = ImageDraw.Draw(image)
    for i, src in enumerate((left, right)):
        image.paste(Image.open(src).convert("RGB").crop(crop), (w * i, 32))
        draw.text(
            (w * i + 9, 6),
            titles[i],
            font=ImageFont.load_default(size=17),
            fill="white",
        )
    image.save(out, quality=94, subsampling=0, optimize=True)


pair(
    left,
    right,
    proof["crop"],
    ["Reported launch", "Current release"],
    a.out / "reported-current.jpg",
)
pair(
    a.source / "engine-quarter.png",
    a.registered / "engine-quarter.png",
    (605, 115, 1370, 745),
    ["Selected equipment fit", "Clean integrated release"],
    a.out / "clean-engine.jpg",
)
proof["engineQuarter"] = compare(
    a.source / "engine-quarter.png",
    a.registered / "engine-quarter.png",
    (605, 115, 1370, 745),
)
m = current["motion"]["stern-turn"]
t = np.asarray(m["samples"])
if np.rad2deg(np.ptp(np.unwrap(t[:, 2]))) < 75:
    raise ValueError("Incomplete clean turn")
steps = np.diff(t[:, 0])
proof["turn"] = {
    "samples": len(t),
    "seconds": [float(t[0, 1]), float(t[-1, 1])],
    "headingChangeDegrees": float(np.rad2deg(np.ptp(np.unwrap(t[:, 2])))),
    "medianMs": float(np.median(steps)),
    "p95Ms": float(np.percentile(steps, 95)),
    "nativeMovieSha256": sha(a.registered / "stern-turn.webm"),
    "dimensions": m["resolution"],
}
for name in ("engine-quarter", "stern-quarter", "launch"):
    proof[name + "Png"] = sha(a.registered / (name + ".png"))
movie = a.out / "clean-turn.mp4"
subprocess.run(
    [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(a.registered / "stern-turn.webm"),
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-preset",
        "fast",
        "-crf",
        "23",
        "-fps_mode",
        "vfr",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(movie),
    ],
    check=True,
)
proof["turn"]["publishedMovieSha256"] = sha(movie)
(a.out / "ordinary-release.json").write_text(json.dumps(proof, indent=2) + "\n")
(a.out / "clean-turn-timestamps.json").write_text(
    json.dumps(
        {"columns": m["columns"], "samples": m["samples"]}, separators=(",", ":")
    )
    + "\n"
)
print(json.dumps(proof, indent=2))
