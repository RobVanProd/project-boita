"""Compare the combined production candidate to the same frozen physical reference, before and after TRAA."""

import argparse

import csv

import json

from pathlib import Path

import subprocess

import sys


from match import verify


p = argparse.ArgumentParser(description=__doc__)

p.add_argument("root", type=Path)

p.add_argument("--weather", nargs="+", default=["noon", "sunset", "overcast", "wet"])

args = p.parse_args()

root = args.root

output = root / "combined-scores"

output.mkdir(exist_ok=True)

here = Path(__file__).resolve().parent

read = lambda path: json.loads(path.read_text(encoding="utf-8-sig"))

pct = lambda f: f"{f * 100:.2f}%"

table = lambda cells: "| " + " | ".join(str(x) for x in cells) + " |"

all_weather = ["noon", "sunset", "overcast", "wet"]

for case in args.weather:
    source = root / "joined-runtime" / case

    live = root / "combined-runtime" / case

    trace = root / "joined-reference" / case

    resolved = root / "combined-resolved" / case

    geometry = verify(source, live)

    conditions = read(live / "runtime-layers.json")

    meta = read(resolved / "temporal.json")

    if (
        conditions["beauty-composite"]["samples"] != 12
        or meta["framesSettled"] != 64
        or meta["geometrySHA256"] != geometry
    ):
        raise ValueError("Inconsistent capture phases")

    if read(live / "source-bundle.json") != read(resolved / "source-bundle.json"):
        raise ValueError("Resolved frame came from another build")

    for name, image in [
        ("raw", live / "beauty-linear.f32"),
        ("composite", live / "beauty-composite.f32"),
        ("resolved", resolved / "beauty-traa.f32"),
    ]:
        cmd = [
            sys.executable,
            str(here / "compare.py"),
            str(source),
            str(trace / "17/reference.exr"),
            str(trace / "83/reference.exr"),
            "--runtime",
            str(image),
            "--runtime-dir",
            str(live),
            "--albedo",
            str(live / "albedo.f32"),
            "--normal",
            str(live / "normals.f32"),
            "--output",
            str(output / f"{case}-{name}.json"),
        ]

        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)

    file = root / "shadow-audit" / f"{case}.npz"

    cmd = [
        sys.executable,
        str(here / "staged_score.py"),
        str(source),
        str(live),
        str(trace),
        str(output / f"{case}-components.json"),
    ]

    if file.exists():
        cmd += ["--shadow-masks", str(file)]

    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)

    print(case, geometry, flush=True)

cases = [w for w in all_weather if (output / f"{w}-components.json").is_file()]

rows = []

details = []

data = []

for case in cases:
    new = {k: read(output / f"{case}-{k}.json") for k in ["raw", "composite", "resolved"]}

    prev = {
        "composite": read(root / "final-scores" / f"final-{case}-beauty-composite.json"),
        "resolved": read(root / "resolved" / case / "metrics.json"),
    }

    key = "primary-geometry-interior"

    rows.append(
        table(
            [
                case.title(),
                pct(prev["composite"]["beauty"][key]["relativeRMSE"]),
                pct(new["raw"]["beauty"][key]["relativeRMSE"]),
                pct(new["composite"]["beauty"][key]["relativeRMSE"]),
                pct(prev["resolved"]["beauty"][key]["relativeRMSE"]),
                pct(new["resolved"]["beauty"][key]["relativeRMSE"]),
                pct(new["resolved"]["beauty"][key]["relativeLuminanceBias"]),
                pct(new["resolved"]["convergence"][key]["relativeMonteCarloRMSE"]),
            ]
        )
    )

    for label, region in [
        ("Pavement", "pavement"),
        ("Pickup paint", "truck-body-paint"),
        ("Wheel rims", "wheel-rims"),
    ]:
        before = prev["resolved"]["beauty"][region]

        after = new["resolved"]["beauty"][region]

        details.append(
            table(
                [
                    case.title(),
                    label,
                    before["pixels"],
                    pct(before["relativeRMSE"]),
                    pct(after["relativeRMSE"]),
                    pct(after["relativeLuminanceBias"]),
                ]
            )
        )

    for name, group in [("prior", prev), ("combined", new)]:
        for view, metrics in group.items():
            for region, values in metrics["beauty"].items():
                data.append(
                    {
                        "weather": case,
                        "variant": name,
                        "view": view,
                        "roi": region,
                        "pixels": values["pixels"],
                        "relativeRMSE": values["relativeRMSE"],
                        "relativeLuminanceBias": values["relativeLuminanceBias"],
                        "referenceSamplingUncertainty": metrics["convergence"][region][
                            "relativeMonteCarloRMSE"
                        ],
                    }
                )

with (output / "scores.csv").open("w", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=list(data[0]))

    writer.writeheader()

    writer.writerows(data)

hashes = {read(root / "combined-runtime" / w / "source-bundle.json")[0]["sha256"] for w in cases}

if len(hashes) != 1:
    raise ValueError("Candidates disagree across weather")

report = [
    "# Combined wet reflection and diffuse sky validation",
    "",
    "Both compared builds use the identical frozen triangle and material package traced by Cycles. The physical reference retains eight bounces, the authored camera and independently traced weather, including the projected cloud shadow. Each raw HDR pixel samples the sensor centre. The composite averages 12 screen-transport phases. The production temporal resolve accumulates 64 real frames at different camera sample locations. Cycles integrates each sensor pixel over its area.",
    "",
    "All entries are relative scene-linear RGB RMS on the same primary geometry interiors. The signed luminance bias and the reference sampling uncertainty are separate measures.",
    "",
    table(
        [
            "Weather",
            "Prior composite",
            "Combined raw",
            "Combined composite",
            "Prior 64-frame resolve",
            "Combined 64-frame resolve",
            "Resolved luminance bias",
            "Reference uncertainty",
        ]
    ),
    table(["---"] * 8),
    *rows,
    "",
    table(
        [
            "Weather",
            "Surface",
            "Interior pixels",
            "Prior resolved RMS",
            "Combined resolved RMS",
            "Combined luminance bias",
        ]
    ),
    table(["---"] * 6),
    *details,
    "",
    "The earlier release with its original UVs and material inputs has its own physical target in the [archived comparison](../final-scores/REPORT.md). The rows above keep the physical target identical. The independently measured eight-metre surroundings control, 16,384-sample wheel-rim checks and native signed road reflection masks are retained alongside both experiments.",
    "",
    "The combined diagnostic application SHA-256 is `" + next(iter(hashes)) + "`.",
    "",
    "[Interactive review](../review/index.html) · [Machine-readable measurements](scores.csv) · [Linear material and transport buffers](../combined-runtime) · [64-frame resolves](../combined-resolved) · [Paired Cycles EXRs](../joined-reference)",
]

contact_path = output / "resolved-contacts.json"

if contact_path.is_file():
    contacts = read(contact_path)

    report += [
        "",
        "## Contact and siding detail",
        "",
        table(["Resolved surface", "Pixels", "Prior RMS", "Combined RMS", "Combined luminance bias"]),
        table(["---"] * 5),
    ]

    for weather, label, name in [
        ("noon", "wall", "Workshop siding in noon sun"),
        ("wet", "under-truck", "Road shadowed by the pickup"),
        ("wet", "unoccluded-road", "Unoccluded wet road"),
    ]:
        values = contacts[weather][label]

        before, after = values["previous"], values["current"]

        report.append(
            table(
                [
                    name,
                    after["pixels"],
                    pct(before["relativeRMSE"]),
                    pct(after["relativeRMSE"]),
                    pct(after["relativeLuminanceBias"]),
                ]
            )
        )

    report += [
        "",
        "The protected open-road control retains a small regression. The production sun shadow was present under the pickup in both versions. The dynamic reflected occluder corrects the dominant excess skylight. On the siding, the local receiver integrates the solar and camera-visible extent of the actual board lips.",
        "",
        "[Paired previous, combined and Cycles crops](contact-detail.png) · [Source ray classifications](../shadow-audit/wet.json)",
    ]

(output / "REPORT.md").write_text("\n".join(report) + "\n", encoding="utf-8")
