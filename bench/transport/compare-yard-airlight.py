"""Compare the original and revised ordinary forecourt and selected holdouts."""

import argparse
from pathlib import Path
import hashlib
import json

import numpy as np
from PIL import Image, ImageDraw


VIEWS = {
    "V1-wet": ("Wet forecourt from above", (516, 240, 1136, 960), (644, 630, 955, 900)),
    "bay-edge-wet": ("Wet pavement at eye height", (470, 336, 1900, 1075), (1110, 680, 1760, 1020)),
    "bay-edge-noon": ("Dry pavement control", (470, 336, 1900, 1075), (1110, 680, 1760, 1020)),
    "V1-noon": ("Dry forecourt from above", (516, 240, 1136, 960), (644, 630, 955, 900)),
    "V3-wet": ("Wet coastal horizon", (200, 330, 1730, 865), (600, 250, 1450, 370)),
    "V4-wet": ("Launch and wake from above", (270, 210, 1650, 944), (650, 526, 1540, 840)),
    "V7-sunset": ("Windshield at sunset", (505, 235, 1410, 900), (747, 385, 1200, 630)),
}


def read_view(directory, receipt, view):
    filename = directory / (view + ".png")
    record = (receipt["standard"] | receipt["poses"])[view]
    if hashlib.sha256(filename.read_bytes()).hexdigest() != record["sha256"]:
        raise ValueError("Frame fingerprint changed for " + view)
    with Image.open(filename) as source:
        return source.convert("RGB"), record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    paths = [args.baseline, args.candidate]
    receipts = [json.loads((path / "holdouts.json").read_text()) for path in paths]
    if len({r["recipe"] for r in receipts}) != 1:
        raise ValueError("Registration differs between both captures")
    tile_width, tile_height = 640, 425
    display = Image.new("RGB", (2 * tile_width, len(VIEWS) * tile_height), "#172022")
    draw = ImageDraw.Draw(display)
    scores = {"inputBundles": [r["bundle"] for r in receipts], "recipe": receipts[0]["recipe"], "views": {}}
    for row, (view, (caption, crop, sample)) in enumerate(VIEWS.items()):
        frames = [read_view(p,r,view) for p,r in zip(paths,receipts)]
        if view.startswith("bay-"):
            for field in ("camera", "projection", "sky", "sun", "wind", "wetness", "exposure", "toneMapping"):
                if frames[0][1][field] != frames[1][1][field]:
                    raise ValueError("Mismatched registered " + field)
        for col,(image,record) in enumerate(frames):
            if image.size != (1920,1080) or record["diagnostics"]["errors"]:
                raise ValueError("Unexpected output for " + view)
            image = image.crop(crop)
            image.thumbnail((tile_width - 16,tile_height - 32),Image.Resampling.LANCZOS)
            x,y=tile_width*col,tile_height*row
            label="Previous" if col==0 else "Revised"
            draw.text((x+9,y+7),f"{caption} | {label}",fill="white")
            display.paste(image,(x+(tile_width-image.width)//2,y+26))
        a,b=(np.asarray(image.crop(sample),dtype=float) for image,_ in frames)
        old,new=[pixel@[.2126,.7152,.0722] for pixel in (a,b)]
        scores["views"][view]={"sampleRectangle":sample,"previousMean":float(old.mean()),"revisedMean":float(new.mean()),
                               "meanAbsoluteDisplayChange":float(abs(old-new).mean()),
                               "nativeImageHashes":[record["sha256"] for _,record in frames]}
    args.output.mkdir(parents=True,exist_ok=True)
    display.save(args.output / "comparisons.jpg", quality=92, optimize=True)
    forecourt = Image.new("RGB", (1280, 750), "#172022")
    annotation = ImageDraw.Draw(forecourt)
    for row, (view, caption) in enumerate((("V1-wet", "From above"), ("bay-edge-wet", "At eye height"))):
        for col, (path, receipt) in enumerate(zip(paths, receipts)):
            image, _ = read_view(path, receipt, view)
            if row:
                image = image.crop(VIEWS[view][1])
            image.thumbnail((628, 350), Image.Resampling.LANCZOS)
            x, y = col * 640, row * 372
            label = "Previous" if col == 0 else "Revised"
            annotation.text((x + 8, y + 4), f"{caption} | {label}", fill="white")
            forecourt.paste(image, (x + (640 - image.width)//2, y + 20))
    forecourt.save(args.output / "forecourt.jpg", quality=93, optimize=True)
    (args.output / "captures.json").write_text(json.dumps(scores,indent=2)+"\n",encoding="utf-8")


if __name__ == "__main__":
    main()
