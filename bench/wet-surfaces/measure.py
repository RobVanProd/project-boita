"""Compare registered half-float ground AOVs from capture.mjs and assemble the review image."""

import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT = 640, 360
LUMA = np.array([0.2126, 0.7152, 0.0722])
CHANNELS = (
    "wet-masks",
    "albedo",
    "roughness",
    "normals",
    "reflections",
    "beauty-opaque",
)


def load(root, state):
    return {
        channel: np.frombuffer(
            gzip.decompress((root / state / (channel + ".f32.gz")).read_bytes()),
            dtype="<f4",
        ).reshape(HEIGHT, WIDTH, 4)
        for channel in CHANNELS
    }


def luminance(array):
    return array[..., :3] @ LUMA


def mean(array):
    return round(float(np.mean(array)), 6)


def measure(layers, mask):
    return {
        "pixels": int(mask.sum()),
        "moisture": mean(layers["wet-masks"][mask, 1]),
        "albedoY": mean(luminance(layers["albedo"][mask])),
        "roughness": mean(layers["roughness"][mask, 0]),
        "meanWorldNormalY": mean(layers["normals"][mask, 1]),
        "reflectionY": mean(luminance(layers["reflections"][mask])),
        "opaqueY": mean(luminance(layers["beauty-opaque"][mask])),
    }


def png01(channel):
    return Image.fromarray(np.uint8(np.rint(np.clip(channel, 0, 1) * 255)))


def station_comparison(out, before, after):
    canvas = Image.new("RGB", (1456, 320), "#f7f6f2")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default(size=17)
    panels = [
        (before / "dry", "Dry surface"),
        (before / "wet", "Wet surface, previous"),
        (after / "wet", "Wet surface, revised"),
    ]
    for index, (folder, caption) in enumerate(panels):
        x = 4 + 484 * index
        draw.text((x + 4, 13), caption, font=font, fill="#202822")
        with Image.open(folder / "display.png") as frame:
            canvas.paste(
                frame.convert("RGB").resize((480, 270), Image.Resampling.LANCZOS),
                (x, 43),
            )
    canvas.save(out / "wet-station.jpg", quality=92, subsampling=0)


def regression(before, after):
    dry = after["dry"]
    wet = after["wet"]
    return {
        "dryOpaqueY": dry["opaqueY"],
        "previousWetOpaqueY": before["wet"]["opaqueY"],
        "revisedWetOpaqueY": wet["opaqueY"],
        "revisedWetReflectionExceedsDry": wet["reflectionY"] > dry["reflectionY"],
        "revisedWetGroundDarkerThanDry": wet["opaqueY"] < dry["opaqueY"],
    }


def image_grid(root, before, after, layers):
    width, header, row, label = 1120, 55, 155, 184
    canvas = Image.new("RGB", (width, header + row * 6 + 18), "#f7f6f2")
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 15)
        title = ImageFont.truetype("DejaVuSans-Bold.ttf", 17)
    except OSError:
        font = ImageFont.load_default(size=15)
        title = ImageFont.load_default(size=17)
    draw.text((14, 17), "BIOTA · V2 verge", font=title, fill="#202822")
    columns = [
        ("Dry ground", before / "dry"),
        ("Wet · previous", before / "wet"),
        ("Wet · revised", after / "wet"),
    ]
    labels = [
        "Street camera",
        "Ground detail",
        "Surface moisture",
        "Roughness",
        "Reflected radiance",
        "Normal tilt",
    ]
    for i, name in enumerate(labels):
        draw.text((14, header + i * row + 50), name, font=font, fill="#202822")
    for j, (name, folder) in enumerate(columns):
        x = label + j * 308
        draw.text((x, 17), name, font=title, fill="#202822")
        beauty = Image.open(folder / "display.png").convert("RGB")
        data = layers[j]
        # Visualize only registered ground and blades. Opaque-scene measurements
        # exclude alpha-blended objects; light grey identifies different receivers.
        g = data["wet-masks"]
        region = np.isin(g[:, :, 0], (1, 2, 3, 4, 6, 8))
        roughness = np.where(region, data["roughness"][:, :, 0], 0.86)
        reflect = np.where(region, luminance(data["reflections"]) / 0.18, 0.86)
        film = np.where(region, g[:, :, 1], 0.86)
        tilt = np.degrees(np.arccos(np.clip(data["normals"][:, :, 1], -1, 1)))
        tilt = np.where(region, tilt / 25, 0.86)
        for i, surface in enumerate(
            [beauty, beauty, png01(film), png01(roughness), png01(reflect), png01(tilt)]
        ):
            box = (0, 0, 640, 360) if i == 0 else (0, 163, 263, 300)
            tile = surface.crop(box)
            if i == 0:
                tile.thumbnail((300, 149), Image.Resampling.LANCZOS)
            else:
                tile = tile.resize((284, 148), Image.Resampling.BILINEAR)
            canvas.paste(tile, (x, header + i * row))
    draw.text(
        (14, header + 6 * row - 1),
        "White endpoints     Moisture and roughness 1.0      Reflections 0.18 scene-linear luminance      Normal tilt 25 degrees from vertical",
        font=font,
        fill="#202822",
    )
    canvas.save(root / "wet-verge.jpg", quality=91, subsampling=0)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for k in ("before", "after", "out"):
        p.add_argument(k, type=Path)
    p.add_argument(
        "--station",
        type=Path,
        nargs=2,
        metavar=("BEFORE", "AFTER"),
        help="Optional dry/wet repeats at the station replay opening",
    )
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    source = [json.loads((r / "scene.json").read_text()) for r in [a.before, a.after]]
    for key in ("cameraWorld", "projection", "sky", "wind", "time", "exposure"):
        if source[0][key] != source[1][key]:
            raise ValueError("Camera/environment mismatch: " + key)
    dry, wet, new = load(a.before, "dry"), load(a.before, "wet"), load(a.after, "wet")
    m = wet["wet-masks"]
    yy, xx = np.indices(m.shape[:2])
    fg = (yy > 181) & (xx < 200)
    road = yy > 200
    masks = {
        "verge": fg & (m[:, :, 0] == 3),
        "soil": fg & (m[:, :, 0] == 3) & (m[:, :, 2] > 0.65),
        "turf": fg & (m[:, :, 0] == 3) & (m[:, :, 2] < 0.35),
        "blades": fg & (m[:, :, 0] == 4),
        "asphalt": road & (m[:, :, 0] == 1),
        "paint": road & (m[:, :, 0] == 2),
        "concrete": road & (m[:, :, 0] == 6),
    }
    if any(int(mask.sum()) < 64 for mask in masks.values()):
        raise ValueError("Insufficient mask support")
    result = {
        "camera": source,
        "dimensions": [WIDTH, HEIGHT],
        "regions": {},
        "dryMaxAbsDifference": {},
    }
    dry_new = load(a.after, "dry")
    for key in CHANNELS:
        result["dryMaxAbsDifference"][key] = float(
            np.abs(dry_new[key] - dry[key]).max()
        )
    for case, base in [("previous", a.before), ("revised", a.after)]:
        result["regions"][case] = {}
        for state in ("dry", "wet", "asphalt", "paint", "soil", "vegetation", "ponded"):
            frames = load(base, state)
            result["regions"][case][state] = {
                region: measure(frames, mask) for region, mask in masks.items()
            }
    if a.station:
        station = result["replayOpening"] = {}
        station_mask = None
        for tag, base in zip(("previous", "revised"), a.station):
            station[tag] = {"camera": json.loads((base / "scene.json").read_bytes())}
            for state in ("dry", "wet"):
                frames = load(base, state)
                foreground = fg & (frames["wet-masks"][:, :, 0] == 3)
                if station_mask is None:
                    station_mask = foreground
                elif not np.array_equal(station_mask, foreground):
                    raise ValueError("Replay opening ground coverage changed")
                station[tag][state] = measure(frames, foreground)
        for key in ("cameraWorld", "projection", "sky", "wind", "time", "exposure"):
            if station["previous"]["camera"][key] != station["revised"]["camera"][key]:
                raise ValueError("Replay opening differs: " + key)
        station["checks"] = regression(station["previous"], station["revised"])
        station_comparison(a.out, *a.station)
    pairs = [
        {key: result["regions"][case][key]["verge"] for key in ("dry", "wet")}
        for case in ("previous", "revised")
    ]
    result["v2Checks"] = regression(*pairs)
    (a.out / "wet-surface-values.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf8"
    )
    image_grid(a.out, a.before, a.after, [dry, wet, new])


if __name__ == "__main__":
    main()
