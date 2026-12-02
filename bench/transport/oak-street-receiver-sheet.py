"""Show the exact street field, two wood receivers and the independent whole-camera reference."""
import argparse
import hashlib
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
p.add_argument("--precision", type=Path, help="Verified wood-only aperture for the independent 4,096-spp crop and error")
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
mask = np.asarray(Image.open(args.mask)) > 0
seeds = []
confidence_seeds = []
for seed in (17, 83):
    folder = args.reference / f"full-1024-{seed}"
    proof = load_json(folder / "render.json")
    if proof["geometrySHA256"] != candidate["hashes"]["geometry.bin"]:
        raise ValueError("The ray-traced tree geometry has changed")
    np.testing.assert_allclose(proof["camera"]["world"], new["camera"], rtol=0, atol=1e-9)
    if proof["sourceManifestSHA256"] != new["surfaceTransfer"]["sourceManifestSHA256"]:
        raise ValueError("Mismatched street surroundings")
    seeds.append(layer_rgb(read_exr(folder / "reference.exr"), "Combined"))
    if args.precision:
        calibration = load_json(args.precision)
        directory = args.reference / f"wood-4096-{seed}"
        measured = load_json(directory / "render.json")
        if (not calibration["identical"] or calibration["aperture"] != measured["sampleAperture"]
                or calibration["aperture"]["maskSHA256"] != hashlib.sha256(args.mask.read_bytes()).hexdigest()
                or measured["sourceContentSHA256"] != proof["sourceContentSHA256"]
                or measured["camera"] != proof["camera"] or measured["seed"] != seed):
            raise ValueError("High-sample camera differs from the original full-frame registration")
        channels = read_exr(directory / "reference.exr")
        if not np.all(channels["transport.Object Index.X"][mask] == 1):
            raise ValueError("Some precision pixels do not see bark")
        confidence_seeds.append(layer_rgb(channels, "Combined"))
reference = np.mean(seeds, axis=0)
images = [native_image(args.baseline, "mid"), native_image(args.baseline, "atlas-complete"),
          native_image(args.receiver, "atlas-complete"), reference]
size = new["surfaceTransfer"]["size"]
headers = ["Production lighting field", "Original 512-square receiver",
           f"Filtered {size}-square receiver", "Cycles · 2 × 1,024 samples"]
luma = np.array([.2126, .7152, .0722])
scores = confidence_seeds or seeds
precise = np.mean(scores, axis=0)
target = (precise @ luma)[mask]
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
    if args.precision:
        pixels = np.asarray(image).copy()
        if col == 3:
            pixels[mask] = (255 * display(precise[mask], exposure) + .5).astype(np.uint8)
        pixels[~mask] = (70, 73, 78)
        image = Image.fromarray(pixels)
    sheet.paste(image.crop(crop).resize((304, 164), Image.Resampling.NEAREST), (x + 8, 221))
    if col < 3:
        delta = ((rgb @ luma)[mask] - target) / target.mean()
        caption = f"Wood bias {delta.mean():+.1%}   ·   NMAE {abs(delta).mean():.1%}"
    else:
        noise = abs((scores[0] @ luma)[mask] - (scores[1] @ luma)[mask]).mean() / target.mean()
        caption = f"Reference seed disagreement {noise:.1%}"
    draw.text((x + 7, 392), caption, fill="#f0f0ec", font=small)
note = (f"Lower row shows a 2x crop of registered bark at the same exposure. Errors use all {mask.sum():,} pixels and both 4,096-spp references. Gray marks excluded scenery."
        if args.precision else f"Fixed 320 x 180 camera, matching clear air and exposure. Lower row shows a 2x crop. NMAE divides mean absolute luminance error by mean reference wood luminance ({mask.sum():,} pixels).")
draw.text((7, 418), note, fill="#bec3c9", font=small)
args.output.parent.mkdir(parents=True, exist_ok=True)
sheet.save(args.output, quality=95, subsampling=0)
