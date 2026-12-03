from pathlib import Path
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def label_font():
    for name in ("segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, 20)
        except OSError:
            continue
    return ImageFont.load_default()


def compare_pixels(reference, candidate, bounds):
    reference = np.asarray(reference.crop(bounds), dtype=np.float32)
    candidate = np.asarray(candidate.crop(bounds), dtype=np.float32)
    delta = np.max(np.abs(reference - candidate), axis=2)
    return {
        "p50": float(np.median(delta)),
        "p90": float(np.percentile(delta, 90)),
        "fractionOver8CodeValues": float((delta > 8).mean()),
        "mean": float(delta.mean()),
    }


def assemble(out):
    labels = ("baseline", "runner", "tufts")
    size = (660, 371)
    header_height = 35
    row_height = size[1] + header_height
    panel = Image.new("RGB", (size[0] * len(labels), 3 * row_height), "#14191e")
    draw = ImageDraw.Draw(panel)
    font = label_font()
    records = {}
    baseline_poses = None
    registered_fields = (
        "camera", "projection", "eye", "target", "sky", "exposure",
        "toneMapping", "outputSpace", "sun", "wind", "wetness",
    )
    standing_crop = (525, 630, 1185, 1001)
    overhead_crop = (1250, 340, 1750, 600)
    for column, label in enumerate(labels):
        folder = out / (label + "-native")
        data = json.loads((folder / "holdouts.json").read_text(encoding="utf-8"))
        if baseline_poses is None:
            baseline_poses = data["poses"]
        views = {}
        records[label] = {"bundle": data["bundle"], "recipe": data["recipe"], "views": views}
        for row, (view, crop) in enumerate((("bank", None), ("bank", standing_crop), ("workshop", None))):
            pose = data["poses"][view]
            diagnostics = pose["diagnostics"]
            assert not diagnostics["errors"] and not diagnostics["assetErrors"]
            assert diagnostics["backend"] == "webgpu"
            for key in registered_fields:
                assert pose[key] == baseline_poses[view][key], (label, view, key)
            with Image.open(folder / (view + ".png")) as source:
                photo = source.convert("RGB")
            assert photo.size == (1920, 1080)
            tile = photo.crop(crop) if crop else photo.resize(size, Image.Resampling.LANCZOS)
            x, y = size[0] * column, row_height * row
            caption = "standing \u00b7 native crop" if crop else view
            draw.text((x + 7, y + 4), label + "   " + caption, font=font, fill="white")
            panel.paste(tile, (x, y + header_height))
            if crop:
                continue
            views[view] = {key: diagnostics[key] for key in ("drawCalls", "triangles", "internalResolution", "adapter")}
            if column:
                bounds = standing_crop if view == "bank" else overhead_crop
                with Image.open(out / "baseline-native" / (view + ".png")) as source:
                    views[view]["pixelDelta"] = compare_pixels(source.convert("RGB"), photo, bounds)
    panel.save(out / "native-comparison.jpg", quality=91, optimize=True)
    (out / "native-comparison.json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    assemble(Path(sys.argv[1]))
