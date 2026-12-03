"""Compare the reflection-support study with the clean production shader."""
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


VIEWS = {
    "station": {
        "edge": (407, 431, 486),
        "core": (133, 427, 344, 470),
        "crop": (42, 378, 474, 640),
    },
    "curb": {
        "edge": (359, 425, 475),
        "core": (230, 404, 440, 451),
        "crop": (20, 358, 452, 620),
    },
}
LUMA = np.array([0.2126, 0.7152, 0.0722])


def read(path):
    data = np.fromfile(path, dtype="<f4").reshape(720, 1280, 4)
    if not np.isfinite(data).all():
        raise ValueError(f"Invalid raster {path}")
    return data[:, :, :3] @ LUMA


def stats(study, release, view, recipe):
    fallback = read(study / f"{view}-noDonor.f32")
    x, start, stop = recipe["edge"]
    x0, y0, x1, y1 = recipe["core"]
    results = {}
    candidate = None
    for case in ("baseline", "taper", "wide", "production"):
        directory = release if case == "production" else study
        layer = directory / f"{view}-{case}.f32"
        delta = fallback - read(layer)
        results[case] = {
            "medianEdgeStep": float(np.median(abs(delta[start:stop, x + 1] - delta[start:stop, x]))),
            "meanCoreContribution": float(np.mean(delta[y0:y1, x0:x1])),
            "linearSha256": sha256(layer.read_bytes()).hexdigest(),
        }
        if case == "wide":
            candidate = delta
        if case == "production":
            results[case]["errorVsWideP99"] = float(np.percentile(
                abs(delta - candidate)[y0:recipe["crop"][3], recipe["crop"][0]:recipe["crop"][2]], 99))
    return results


def figure(study, release, output, results):
    canvas = Image.new("RGB", (924, 665), "#1c231e")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 16)
    title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 25)
    draw.text((18, 12), "Wet pickup reflection at the same two cameras", fill="#f5f6ef", font=title)
    for i, heading in enumerate(("Previous road reflection", "Production correction")):
        draw.text((18 + i * 457, 49), heading, fill="#dce7dc", font=font)
    for j, (view, recipe) in enumerate(VIEWS.items()):
        for i, (directory, case) in enumerate(((study, "baseline"), (release, "production"))):
            x, y = 18 + i * 457, 76 + j * 285
            crop = Image.open(directory / f"{view}-{case}.png").convert("RGB").crop(recipe["crop"])
            canvas.paste(crop, (x, y))
            label = "Station" if view == "station" else "Offset camera"
            value = results[view][case]["medianEdgeStep"]
            draw.text((x, y + 265), f"{label}   ·   linear edge step {value:.4f}", fill="#cfdbce", font=font)
    canvas.save(output / "wet-pickup-reflections.jpg", quality=93)


def main():
    study, release, output = map(Path, sys.argv[1:])
    output.mkdir(parents=True, exist_ok=True)
    receipt = json.loads((release / "receipt.json").read_text(encoding="utf8"))
    control = json.loads((study / "receipt.json").read_text(encoding="utf8"))
    for view in VIEWS:
        prior, current = (next(row for row in record["runs"] if row["view"] == view)
                          for record in (control, receipt))
        for key in ("camera", "projection", "wetness", "sky"):
            if prior[key] != current[key]:
                raise ValueError(f"Unmatched {key} for {view}")
    results = {view: stats(study, release, view, recipe) for view, recipe in VIEWS.items()}
    figure(study, release, output, results)
    (output / "wet-pickup-reflections.json").write_text(
        json.dumps({"trial": control, "production": receipt, "regions": VIEWS, "results": results}, indent=2) + "\n",
        encoding="utf8",
    )
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
