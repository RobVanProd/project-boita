from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import argparse, json
from urllib.parse import urljoin

cli = argparse.ArgumentParser(
    description="Review the eight matched native photographed-canopy pairs."
)
cli.add_argument("capture", type=Path)
cli.add_argument(
    "--preview-url", default="http://127.0.0.1:4173", help="Local Vite preview URL"
)
args = cli.parse_args()
base = args.capture
live = urljoin(
    args.preview_url, "/lab-oak-optics/?oak=scans-backlit&labView=canopy&weather=noon"
)
cases = ["noon", "sunset", "overcast", "wet"]
views = ["overview", "canopy"]
data = {c: json.loads((base / c / "capture.json").read_text()) for c in cases}
assert (
    len({x["geometrySHA256"] for x in data.values()})
    == len({x["bundleSHA256"] for x in data.values()})
    == 1
)
for view in views:
    assert len({tuple(x["views"][view]["camera"]) for x in data.values()}) == 1
for view in [*views, "detail"]:
    w, h = (740, 416) if view != "detail" else (740, 420)
    sheet = Image.new("RGB", (w * 2, (h + 38) * 4 + 45), "#13211c")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=20)
    for j, name in enumerate(
        ["Photographed blades", "Photographed blades + transmitted skylight"]
    ):
        draw.text((j * w + 12, 8), name, font=font, fill="#f2f2ec")
    for i, c in enumerate(cases):
        top = 45 + i * (h + 38)
        draw.text((12, top), c.capitalize(), font=font, fill="#e7e8de")
        for j, mode in enumerate(["scans", "scans-backlit"]):
            img = Image.open(
                base
                / c
                / ((view if view != "detail" else "canopy") + "-" + mode + ".png")
            ).convert("RGB")
            assert img.size == (1920, 1080)
            tile = (
                img.crop((420, 215, 420 + w, 215 + h))
                if view == "detail"
                else img.resize((w, h), Image.Resampling.LANCZOS)
            )
            sheet.paste(tile, (j * w, top + 34))
    sheet.save(base / (view + ".jpg"), quality=95, subsampling=0)
row = lambda x, view: "| {} | {} | {:,} | {:.4f} | {:.4f} | {:+.1%} |".format(
    x["weather"].capitalize(),
    view,
    x["views"][view]["pixels"],
    x["views"][view]["scans"],
    x["views"][view]["backlit"],
    x["views"][view]["relativeGain"],
)
rows = "\n".join(row(data[c], v) for c in cases for v in views)
d = data["noon"]
diff = max(x["views"][v]["albedoChanged"] for x in data.values() for v in views)
max_albedo = max(x["views"][v]["albedoMax"] for x in data.values() for v in views)
outside = max(
    x["views"][v]["otherMeanAbsoluteDelta"] for x in data.values() for v in views
)
albedo_result = (
    "The native unlit albedo matched pixel for pixel in all eight full frames."
    if diff == 0
    else f"The maximum count of changed unlit albedo pixels in any full frame was {diff:,}. Across these comparisons the maximum absolute channel difference was {max_albedo:.7f}."
)
outside_result = (
    "Opaque surface radiance changed only on visible oak blades in all eight comparisons."
    if outside == 0
    else f"The largest mean absolute change in opaque radiance outside the visible blades was {outside:.6g}."
)
txt = f"""# Photographed oak with transmitted skylight

[Open the ten-metre roadside laboratory]({live}). The **Oak foliage** selector switches between **Photographed blades** and **Photographed blades + transmitted skylight**. Camera and weather can be changed in place through the controls.

[Street overviews](overview.jpg) · [Close canopy views](canopy.jpg) · [Native-scale detail](detail.jpg)

The existing station oak uses {d["blades"]:,} individually oriented photographed blades. The optional lighting adds irradiance from the reverse face using the existing sky PMREM, directional visibility and local bounce field, integrated against the same absorption and thickness used by its direct transmission. It applies to a private material on this oak. The native street-context capture retains buildings, ground cover, sky, calibration objects, the installed pickup and passing street traffic.

## Native comparisons

Each pair uses the same 1920 × 1080 camera, time 42, weather, exposure, wind pose and projected geometry. The PNGs show the ordinary display pipeline after at least 64 consecutive frames. For measurement, a separate unjittered pre-display pass records opaque surface radiance. Mean luminance uses scene-linear sRGB over pixels where hiding the station oak blades changes unlit albedo.

| Weather | Camera | Visible oak pixels | Scans alone, mean Y | Transmitted skylight, mean Y | Difference |
| --- | --- | ---: | ---: | ---: | ---: |
{rows}

All eight pairs matched the same leaf positions, indices, normals, UVs, vertex colors, bending weights and attached wood. The common geometry SHA-256 is `{d["geometrySHA256"]}`. All three source maps, material parameters and every other object's geometry and material identity matched before and after repeated selector changes. The scan-only material had no reverse-side hook. The treated material retained exactly one after selecting it repeatedly. {albedo_result} {outside_result} Each condition directory contains its original PNGs and JSON measurements, including camera matrices, unlit differences and geometry, mask and bundle hashes.

Validating the absolute brightness requires an independently calibrated reference for these same blade orientations. The earlier Cycles comparison used the original broadleaf cards and palm. Its geometry, coverage and normals differ. This capture measures the WebGPU lighting response of the photographed oak.

"""
(base / "REPORT.md").write_text(txt, encoding="utf-8")
