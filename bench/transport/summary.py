"""Summarize the physical four-weather comparison, with input provenance and independent variance."""

import argparse
import csv
import json
from pathlib import Path

from PIL import Image, ImageDraw
import numpy as np

from exr import read_exr, layer_rgb
from compare import raw_file
from review import display, WEATHERS

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("root", type=Path)
p.add_argument("--images-only", action="store_true")
args = p.parse_args()
root = args.root
result = root / "final-scores"
result.mkdir(exist_ok=True)
load = lambda path: json.loads(path.read_text(encoding="utf-8-sig"))


def percentage(x):
    return f"{100 * x:.2f}%"


def row(values):
    return "| " + " | ".join(map(str, values)) + " |"


def dataset(which, weather, view="beauty-composite"):
    return load(result / f"{which}-{weather}-{view}.json")


def layout(column):
    image = Image.new("RGB", (3 * 320, 4 * 210), (22, 24, 27))
    draw = ImageDraw.Draw(image)
    for j, weather in enumerate(WEATHERS):
        real = root / "joined-runtime" / weather
        reference = root / "joined-reference" / weather
        a, b = [
            layer_rgb(read_exr(reference / str(seed) / "reference.exr"), "Combined") for seed in (17, 83)
        ]
        live = raw_file(real / "beauty-composite.f32", 320, 180)
        ref = (a + b) * 0.5
        delta = (live - ref) @ np.array([0.2126, 0.7152, 0.0722])
        # Fixed EV-like visualization; sensitivity independent of each weather's extrema.
        residual = np.sqrt(np.clip(np.abs(delta), 0, 1))
        diff = np.zeros((180, 320, 3))
        diff[:, :, 0] = np.where(delta >= 0, residual, 0.12 * residual)
        diff[:, :, 1] = 0.35 * residual
        diff[:, :, 2] = np.where(delta < 0, residual, 0.12 * residual)
        for i, (src, text) in enumerate(
            [
                (display(live, WEATHERS[weather]), "Real-time"),
                (display(ref, WEATHERS[weather]), "Cycles"),
                (diff, "Signed residual"),
            ]
        ):
            image.paste(
                Image.fromarray((255 * src).clip(0, 255).astype("uint8")), (320 * i, 210 * j + 27)
            )
            draw.text((320 * i + 5, 210 * j + 8), weather.title() + " / " + text, fill=(225, 225, 225))
    image.save(result / column, quality=94, subsampling=0)


if args.images_only:
    layout("comparison.jpg")
    raise SystemExit(0)
rows = [
    "# Matched road transport measurements",
    "",
    "The camera, time, authored tangent basis, clipped primary triangles, wet or dry material state, HDR environment and directional emitter were held fixed within each comparison. Blender Cycles 5.2.1 traced eight bounces at 320 × 180 with two independent 1,024-sample seeds per weather. Values below are scene-linear relative RGB RMS using a one-pixel erosion around material edges.",
    "",
    row(
        [
            "Weather",
            "Archived¹",
            "Final raw",
            "Final composite",
            "Final with earlier SSGI²",
            "Pavement",
            "Pickup paint",
            "Wheel rims",
            "Reference sampling error³",
        ]
    ),
    row(["---"] * 9),
]
details = []
for weather in WEATHERS:
    raw = dataset("final", weather, "beauty-linear")
    current = dataset("final", weather)
    legacy = dataset("legacy", weather)
    archive = dataset("archive", weather)
    primary = "primary-geometry-interior"
    scores = [
        archive["beauty"][primary]["relativeRMSE"],
        raw["beauty"][primary]["relativeRMSE"],
        current["beauty"][primary]["relativeRMSE"],
        legacy["beauty"][primary]["relativeRMSE"],
    ]
    for region in ["pavement", "truck-body-paint", "wheel-rims"]:
        scores.append(current["beauty"][region]["relativeRMSE"])
    scores.append(current["convergence"][primary]["relativeMonteCarloRMSE"])
    rows.append(row([weather.title()] + [percentage(i) for i in scores]))
    ck = current["closure"]["all"]
    details.append(
        row(
            [
                weather.title(),
                ck["whiteCoveragePixels"],
                percentage(ck["validCoverage"]["relativeRMSE"]),
                f"{current['normalAngleDegrees']['median']:.2f}°",
                f"{current['normalAngleDegrees']['p90']:.2f}°",
                percentage(current["beauty"][primary]["relativeLuminanceBias"]),
                percentage(current["convergence"]["wheel-rims"]["relativeMonteCarloRMSE"]),
            ]
        )
    )
rows += [
    "",
    "¹ Geometry positions, geometric normals and frozen bending attributes match the archived application byte-for-byte across all four settings. UVs, vertex color and tangents changed with the material edits. The archived application used the original materials and lighting. Its physical reference uses those inputs and excludes its artificial fill. The before/after percentages therefore describe error against each build’s own physical target.",
    "",
    "² The legacy SSGI control keeps the final geometry, materials, sun, sky and probe identical. Each real-time composite averages the same 12 deterministic phases.",
    "",
    "³ Sampling error is the relative RMS of half the difference between independent seed images. Glossy noon reflections remain more variable than the aggregate.",
    "",
    row(
        [
            "Weather",
            "Covered pixels",
            "Opaque lighting sum RMS",
            "Median normal angle",
            "90th percentile normal angle",
            "Primary luminance bias",
            "Rim sampling error",
        ]
    ),
    row(["---"] * 7),
    *details,
    "",
    "The diagnostic buffers are top-down scene-linear RGBA float32. The opaque beauty closure uses direct + indirect + reflections + emission on unit-coverage pixels. Glass combines differently between the real-time forward-alpha material and Cycles. The 48-texel/m GPU surface bakes reproduce the production road, sidewalk and terrain shaders over the actual triangles. Most of this camera’s primary pixels belong to the road and pickup; thin-leaf optical agreement at the coast remains unmeasured by this camera.",
    "",
    "The finite primary fixture omits surrounding buildings from Cycles secondary rays. A separate eight-metre guard of 7,060 genuine exported mesh pieces left every same-seed primary material ID unchanged. At noon it changed average radiance by −0.95% on all geometry, −0.68% on asphalt, −1.86% on the pickup paint and −2.02% on rims. The production reflection probe sees farther than this guard. The local ray control and geometric sky-visibility results are in the adjacent guard-reference and secondary-controls.json.",
    "",
    "The solar cloud transmittance uses the actual bilinear quantized 33 × 33 source grid and the per-ray ground projection. An independent analytic Lambert-card test covered 25,880 samples and measured 0.00132% 95th-percentile absolute relative error. Both renderers use linear Rec.709 before any display transform.",
    "",
    "[Four-weather comparison](comparison.jpg) · [Per-surface numeric data](scores.csv) · [Scene and runtime buffers](../joined-runtime) · [Physical EXRs and AOVs](../joined-reference) · [Legacy same-scene control](../joined-legacy) · [Archived scene and buffers](../archive-runtime) · [Archived physical EXRs](../archive-reference)",
]
rims = load(result / "rim-high-spp-joined-runtime.json")["regions"]["rims"]
old_rims = load(result / "rim-high-spp-joined-legacy.json")["regions"]["rims"]
rows.extend(
    [
        "",
        "Two 16,384-sample renders of each wheel border reduced reference uncertainty on all 610 interior rim pixels to "
        + percentage(rims["controlRelativeMonteCarloRMSE"])
        + ". Current screen transport scored "
        + percentage(rims["runtimeVsControl"]["relativeRMSE"])
        + " RMS and "
        + percentage(rims["runtimeVsControl"]["relativeLuminanceBias"])
        + " signed luminance bias there; the same-scene earlier screen transport scored "
        + percentage(old_rims["runtimeVsControl"]["relativeRMSE"])
        + " and "
        + percentage(old_rims["runtimeVsControl"]["relativeLuminanceBias"])
        + ". The primary material IDs remained unchanged in both high-sample borders.",
    ]
)
shadow = load(root / "shadow-audit" / "wet.json")
truck = shadow["radiance"]["under-truck"]
rows.extend(
    [
        "",
        f"Opaque geometry sun rays identified {truck['pixels']:,} wet road pixels in the pickup’s cast shadow. The median real-time direct contribution was zero. The real-time environment reflection averaged {truck['liveMeans']['reflections']:.4f} versus {truck['cyclesMeans']['glossyDirect'] + truck['cyclesMeans']['glossyIndirect']:.4f} from the physical glossy lobe. The actual pickup was the next hit for {100 * truck['mirrorRayFirstHitsVehicleFraction']:.2f}% of their mirror rays. The wet reflection/contact deficit is visible in this particular production build. Single-centre raw samples can additionally alias small fixtures and vehicle trim.",
    ]
)
combined_rows = []
for variant in ("final", "legacy", "archive"):
    for weather in WEATHERS:
        for view in ("beauty-linear", "beauty-composite"):
            file = result / f"{variant}-{weather}-{view}.json"
            if not file.exists():
                continue
            score = load(file)
            for roi, values in score["beauty"].items():
                combined_rows.append(
                    {
                        "variant": variant,
                        "weather": weather,
                        "view": view,
                        "roi": roi,
                        "pixels": values["pixels"],
                        "relativeRMSE": values["relativeRMSE"],
                        "noiseCorrectedRelativeRMSE": values["noiseCorrectedRelativeRMSE"],
                        "relativeLuminanceBias": values["relativeLuminanceBias"],
                        "referenceRelativeMonteCarloRMSE": score["convergence"][roi][
                            "relativeMonteCarloRMSE"
                        ],
                    }
                )
with (result / "scores.csv").open("w", newline="") as out:
    writer = csv.DictWriter(out, fieldnames=list(combined_rows[0]))
    writer.writeheader()
    writer.writerows(combined_rows)
layout("comparison.jpg")
(result / "REPORT.md").write_text("\n".join(rows) + "\n", encoding="utf-8")
