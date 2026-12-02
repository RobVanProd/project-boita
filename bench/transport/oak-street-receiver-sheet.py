"""Show the exact street field, two wood receivers and the independent whole-camera reference."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from exr import layer_rgb, read_exr
from review import display


def native_image(root, mode):
    pixels = np.fromfile(root / (mode + "-resolved-clear.f32"), "<f4")
    return pixels.reshape(180, 320, 4)[:, :, :3]


def load_json(file):
    return json.loads(file.read_text())


p = argparse.ArgumentParser(description=__doc__)
p.add_argument("baseline", type=Path, help="Original street-air-native/back")
p.add_argument("receiver", type=Path, help="Reduced high-resolution receiver native capture")
p.add_argument("reference", type=Path, help="Whole-camera Cycles street-reference/back")
p.add_argument("fixture", type=Path, help="Original backlit camera scene.json")
p.add_argument("mask", type=Path, help="Frozen wood mask")
p.add_argument("output", type=Path)
args = p.parse_args()

baseline = load_json(args.baseline / "native.json")
candidate = load_json(args.receiver / "native.json")
for key in ("bundle", "hashes", "field", "ordinaryStreet"):
    if candidate[key] != baseline[key]:
        raise ValueError("The two native observations differ in " + key)
base = next(s for s in baseline["settings"] if s["name"] == "atlas-complete")
new = next(s for s in candidate["settings"] if s["name"] == "atlas-complete")
if not new["clearAirPair"] or not base["clearAirPair"]:
    raise ValueError("Stage requires a temporally settled clear-air pair")
for key in ("camera", "projection", "atmospherePhase"):
    if new[key] != base[key]:
        raise ValueError("Mismatched receiver registration or sampling in " + key)
seeds = []
for seed in (17, 83):
    folder = args.reference / f"full-1024-{seed}"
    proof = load_json(folder / "render.json")
    if proof["geometrySHA256"] != candidate["hashes"]["geometry.bin"]:
        raise ValueError("The ray-traced tree geometry has changed")
    np.testing.assert_allclose(proof["camera"]["world"], new["camera"], rtol=0, atol=1e-9)
    if proof["sourceManifestSHA256"] != new["surfaceTransfer"]["sourceManifestSHA256"]:
        raise ValueError("Mismatched street surroundings")
    seeds.append(layer_rgb(read_exr(folder / "reference.exr"), "Combined"))
reference = np.mean(seeds, axis=0)
images = [native_image(args.baseline, "mid"), native_image(args.baseline, "atlas-complete"),
          native_image(args.receiver, "atlas-complete"), reference]
size = new["surfaceTransfer"]["size"]
headers = ["Production lighting field", "Original 512-square receiver",
           f"Filtered {size}-square receiver", "Cycles · 2 × 1,024 samples"]
luma = np.array([.2126, .7152, .0722])
mask = np.asarray(Image.open(args.mask)) > 0
target = (reference @ luma)[mask]
exposure = load_json(args.fixture)["lighting"]["displayExposure"]
font = ImageFont.truetype("arial.ttf", 16)
small = ImageFont.truetype("arial.ttf", 14)
sheet = Image.new("RGB", (1280, 443), "#17191c")
draw = ImageDraw.Draw(sheet)
# Same 152 × 82-pixel registration in every panel: central trunk, major fork and neighboring sky.
crop = (117, 75, 269, 157)
for col, (rgb, title) in enumerate(zip(images, headers)):
    x = col * 320
    draw.text((x + 7, 5), title, fill="white", font=font)
    image = Image.fromarray((255 * display(rgb, exposure) + .5).astype(np.uint8))
    sheet.paste(image, (x, 31))
    draw.rectangle((x + crop[0], 31 + crop[1], x + crop[2] - 1, 31 + crop[3] - 1), outline="#e5c987")
    # Nearest neighbor preserves the measured pixels without adding synthetic sharpness.
    sheet.paste(image.crop(crop).resize((304, 164), Image.Resampling.NEAREST), (x + 8, 221))
    if col < 3:
        delta = ((rgb @ luma)[mask] - target) / target.mean()
        caption = f"Wood bias {delta.mean():+.1%}   ·   NMAE {abs(delta).mean():.1%}"
    else:
        noise = abs((seeds[0] @ luma)[mask] - (seeds[1] @ luma)[mask]).mean() / target.mean()
        caption = f"Reference seed disagreement {noise:.1%}"
    draw.text((x + 7, 392), caption, fill="#f0f0ec", font=small)
draw.text((7, 418), f"Fixed 320 × 180 camera, matching clear air and exposure. Lower row shows a 2× crop. NMAE is mean absolute luminance error divided by mean reference wood luminance ({mask.sum():,} pixels).", fill="#bec3c9", font=small)
args.output.parent.mkdir(parents=True, exist_ok=True)
sheet.save(args.output, quality=95, subsampling=0)
