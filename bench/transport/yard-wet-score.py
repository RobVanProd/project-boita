"""Measure registered wet-surface controls on pavement, road and neighboring materials."""

import gzip
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw

Y = [0.2126, 0.7152, 0.0722]
VIEW_REGIONS = {
    "V1-wet": {
        "asphalt": (600, 620, 960, 920),
        "road": (1013, 625, 1040, 748),
        "roof": (743, 386, 851, 514),
    },
    "bay-edge-wet": {
        "bright asphalt": (1110, 638, 1880, 1040),
        "left asphalt": (46, 565, 520, 1015),
    },
    "bay-edge-noon": {
        "bright asphalt": (1110, 638, 1880, 1040),
        "left asphalt": (46, 565, 520, 1015),
    },
}


def hash_checked(path, expected):
    contents = path.read_bytes()
    if hashlib.sha256(contents).hexdigest() != expected:
        raise ValueError(f"Changed capture {path.name}")
    return contents


def main():
    directory = Path(sys.argv[1])
    receipt = json.loads((directory / "receipt.json").read_text())
    stride = receipt["stride"]
    width, height = 1920, 1080
    xs, ys = np.meshgrid(np.arange(0, width, stride), np.arange(0, height, stride))
    scores = {}
    crops = []
    for pose, p in receipt["poses"].items():
        captures = p["captures"]
        registered = captures["stock"]
        position_key = pose + "-stock-position.f32.gz"
        position = decode(directory, position_key, registered, xs.shape)
        boxes = VIEW_REGIONS[pose]
        posescores = scores[pose] = {}
        for case, capture in captures.items():
            image_key = f"{pose}-{case}.png"
            hash_checked(directory / image_key, capture["image"])
            image = Image.open(directory / image_key).convert("RGB")
            if image.size != (width, height):
                raise ValueError("Unexpected image dimensions")
            display = np.asarray(image)[::stride, ::stride, :3] @ Y
            layers = {
                name.split(f"{pose}-{case}-", 1)[1].split(".", 1)[0]: decode(directory, name, capture, xs.shape)
                for name in capture["buffers"] if not name.endswith("-position.f32.gz")
            }
            for label, (x0, y0, x1, y1) in boxes.items():
                mask = (xs >= x0) & (xs < x1) & (ys >= y0) & (ys < y1) & (position[:, :, 3] > .99)
                if "asphalt" in label:
                    mask &= abs(position[:, :, 1] - 2.69) < .003
                pixels = display[mask]
                values = {
                    "samples": len(pixels),
                    "displayMean": float(pixels.mean()),
                    "displayP90": float(np.percentile(pixels, 90)),
                    "above200": float((pixels >= 200).mean()),
                }
                for layer, array in layers.items():
                    if layer == "normals":
                        values["normalY"] = float(array[mask, 1].mean())
                    else:
                        values[layer] = float((array[mask, :3] @ Y).mean())
                posescores.setdefault(label, {})[case] = values
        if pose.endswith("wet"):
            crop = (535,270,1115,950) if pose == "V1-wet" else (465,330,1900,1070)
            crops.append((pose,crop,captures))
    columns = ["stock","no-fog","dry-yard","absorption","half-film"]
    tile = (375,305)
    sheet = Image.new("RGB",(tile[0]*len(columns),tile[1]*len(crops)), "#20272a")
    draw = ImageDraw.Draw(sheet)
    for row,(pose,crop,captures) in enumerate(crops):
        for col,control in enumerate(columns):
            if control not in captures:
                continue
            thumbnail = Image.open(directory / f"{pose}-{control}.png").crop(crop)
            thumbnail.thumbnail((tile[0]-12,tile[1]-30),Image.Resampling.LANCZOS)
            x,y=tile[0]*col,tile[1]*row
            draw.text((x+7,y+6),f"{pose} | {control}",fill="white")
            sheet.paste(thumbnail,(x+6,y+24))
    if crops:
        sheet.save(directory / "comparison.jpg",quality=93)
    (directory / "scores.json").write_text(json.dumps(scores,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(scores,indent=2))


def decode(directory, name, capture, shape):
    packed = hash_checked(directory / name, capture["buffers"][name])
    return np.frombuffer(gzip.decompress(packed),dtype="<f4").reshape(*shape,4)


if __name__ == "__main__":
    main()
