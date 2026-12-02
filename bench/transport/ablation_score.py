"""Score one or more runtime compositor ablations against an unchanged fixture reference."""

from pathlib import Path
import argparse, csv, json, subprocess, sys

parser = argparse.ArgumentParser()
parser.add_argument("source", type=Path)
parser.add_argument("reference", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("variants", nargs="+", help="name=directory, one subdirectory per weather")
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)
rows = []
script = Path(__file__).with_name("compare.py")
for item in args.variants:
    label, root = item.split("=", 1)
    for directory in sorted(Path(root).iterdir()):
        name = directory.name
        s = args.source / name
        r = args.reference / name
        if not directory.is_dir() or not (r / "83/reference.exr").exists():
            continue
        for view in ("beauty-linear", "beauty-composite"):
            if not (directory / (view + ".f32")).exists():
                continue
            target = args.output / f"{label}-{name}-{view}.json"
            cmd = [
                sys.executable,
                str(script),
                str(s),
                str(r / "17/reference.exr"),
                str(r / "83/reference.exr"),
                "--runtime",
                str(directory / (view + ".f32")),
                "--output",
                str(target),
            ]
            if (directory / "fixture-signature.json").is_file():
                cmd += ["--runtime-dir", str(directory)]
            elif s.resolve() != directory.resolve():
                raise ValueError("Reference geometry signature required " + str(directory))
            if (directory / "albedo.f32").is_file():
                cmd += [
                    "--albedo",
                    str(directory / "albedo.f32"),
                    "--normal",
                    str(directory / "normals.f32"),
                ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
            stats = json.loads(target.read_text())
            for roi, v in stats["beauty"].items():
                rows.append(
                    {
                        "variant": label,
                        "weather": name,
                        "view": view,
                        "roi": roi,
                        "pixels": v["pixels"],
                        "relativeRMSE": v["relativeRMSE"],
                        "meanBiasEV": v["meanLuminanceRatioEV"],
                        "relativeLuminanceBias": v["relativeLuminanceBias"],
                        "referenceRelativeMonteCarloRMSE": stats["convergence"][roi][
                            "relativeMonteCarloRMSE"
                        ],
                    }
                )
with (args.output / "scores.csv").open("w", newline="") as f:
    if rows:
        w = csv.DictWriter(f, fieldnames=rows[0])
        w.writeheader()
        w.writerows(rows)
print("Scored", len(rows), "camera/material/variant slices.")
