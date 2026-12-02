"""Publish the registered native windshield, incident-ray and cabin measurements."""

import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("capture", type=Path)
parser.add_argument("media", type=Path)
args = parser.parse_args()
args.media.mkdir(parents=True, exist_ok=True)
doc = json.loads((args.capture / "pane.json").read_text(encoding="utf8"))
assert (
    doc["diagnostic"]["backend"] == "webgpu" and len(doc["diagnostic"]["bundle"]) == 64
)
font = ImageFont.load_default(size=19)
Y = np.array([0.2126, 0.7152, 0.0722])


def lum(v):
    return float(np.dot(v, Y))


def sheet(heads, rows, out):
    width, height = 440, 248
    board = Image.new(
        "RGB", (width * len(heads), 40 + (height + 28) * len(rows)), "#15221e"
    )
    draw = ImageDraw.Draw(board)
    for i, title in enumerate(heads):
        draw.text((width * i + 6, 8), title, fill="white", font=font)
    for j, (label, files) in enumerate(rows):
        y = 40 + j * (height + 28)
        draw.text((7, y), label, fill="white", font=font)
        for i, file in enumerate(files):
            with Image.open(args.capture / file) as im:
                assert im.size == (1280, 720)
                im = im.convert("RGB").resize((width, height), Image.Resampling.LANCZOS)
                assert max(high - low for low, high in im.getextrema()) > 32
                board.paste(im, (i * width, y + 26))
    board.save(args.media / out, quality=91, subsampling=0)


lens = []
moving = []
readings = []
for row in doc["rows"]:
    site = row["site"]
    deg = row["requestedAngle"]
    assert (
        row["rayDepths"] == [1]
        and abs(row["measuredF"] - row["independentPolarizationsF"]) < 0.001
    )
    lens.append(
        (
            f"{row['actualMeanAngle']:.1f}° incidence",
            [
                f"pane-{deg}-{k}.jpg"
                for k in ["combined", "sky", "rough", "mirror", "cabin"]
            ],
        )
    )
    o = site["cabinOpening"]
    rs = site["edgeContrast"]
    assert len(o["loci"]) == 5 and min(v["samples"] for v in o["loci"]) == 96
    assert (
        rs["actual"]["pairs"] == rs["rougher"]["pairs"] and rs["actual"]["pairs"] > 100
    )
    values = {k: lum(site[k]) for k in ["actual", "skyOnly", "rougher", "directRay"]}
    values.update({k + "Y": lum(v) for k, v in site["cabinChannels"].items()})
    values["transmittedY"] = (
        lum(row["transmittedRGB"])
        if "transmittedRGB" in row
        else lum(row["linear"]["black"])
    )
    values["reflectedFractionOfSampleRadiance"] = lum(site["actual"]) / lum(
        row["linear"]["combined"]
    )
    values["paneCentreToCaptureMetres"] = float(
        np.linalg.norm(np.array(site["captureCentre"]) - site["point"])
    )
    values["meanOpenFraction"] = float(
        np.mean([v["open"] / v["samples"] for v in o["loci"]])
    )
    values["meanOpenAboveHorizonOfUpward"] = sum(
        v["openAboveHorizon"] for v in o["loci"]
    ) / max(1, sum(v["upward"] for v in o["loci"]))
    values["fieldSkyVisibility"] = float(
        np.mean([v["fieldSkyVisibility"] for v in o["loci"]])
    )
    readings.append(
        {
            "degrees": row["actualMeanAngle"],
            "measuredGlassWeight": row["measuredF"],
            "rays": row["sampledRays"],
            "backing": row["backing"],
            "values": values,
            "site": site,
        }
    )
    print(deg, {k: round(v, 5) for k, v in values.items()}, rs)
    if site["movingCard"]:
        card = site["movingCard"]
        assert len(card["cameraPath"]) == 3
        print(
            "path",
            [
                (
                    v["travel"],
                    [
                        abs(lum(v["present"][k]) - lum(v["absent"][k]))
                        for k in ["pane", "ray"]
                    ],
                )
                for v in card["cameraPath"]
            ],
        )
        moving = [
            (
                "Actual mirror direction, card fixed in world",
                [f"pane-{deg}-{tag}Ray.jpg" for tag in ["left", "center", "right"]],
            ),
            (
                "Appearance through the production windshield",
                [f"pane-{deg}-{tag}Pane.jpg" for tag in ["left", "center", "right"]],
            ),
        ]
sheet(
    [
        "Street windshield",
        "Distant probe, sun retained",
        "Roughness raised to 0.18",
        "Scene in mirror direction",
        "Cabin with pane hidden",
    ],
    lens,
    "cabin-site.jpg",
)
sheet(
    ["Camera -0.85 m", "Camera at center", "Camera +0.85 m"],
    moving,
    "cabin-moving-reflector.jpg",
)
(args.media / "cabin-site.json").write_text(
    json.dumps({"capture": doc["diagnostic"], "views": readings}, indent=2) + "\n",
    encoding="utf8",
)
