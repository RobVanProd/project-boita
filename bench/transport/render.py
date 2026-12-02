"""Render independent scene-linear references and score the matching live buffers."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("fixture", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument(
    "--blender",
    type=Path,
    default=os.environ.get('BLENDER_BIN') or shutil.which('blender'),
    help='Blender executable (defaults to BLENDER_BIN or blender on PATH)',
)
parser.add_argument("--resume", action="store_true")
parser.add_argument("--samples", type=int, default=128)
parser.add_argument("--threads", type=int, default=6)
parser.add_argument("--weather", nargs="+", default=["noon", "sunset", "overcast", "wet"])
parser.add_argument("--cloud-spatial", action="store_true")
parser.add_argument("--crop-pixels", type=int, nargs=4, metavar=("X0", "Y0", "X1", "Y1"))
parser.add_argument('--secondary-donors', type=Path, help='Surveyed secondary-ray world package with matching weather and phase')
args = parser.parse_args()
if args.blender is None or not args.blender.is_file():
    parser.error('Set --blender or BLENDER_BIN to the installed Blender executable, or put blender on PATH.')
here = Path(__file__).resolve().parent


def input_digest(directory):
    scene = json.loads((directory / "scene.json").read_text(encoding="utf-8-sig"))
    files = {"scene.json", "geometry.bin"}
    files.update(texture["filename"] for texture in scene["textures"])
    for material in scene["materials"]:
        baked = material.get("baked")
        if baked:
            files.update([baked["surface"], baked["normal"]])
    digest = hashlib.sha256()
    for name in sorted(files):
        with (directory / name).open("rb") as file:
            digest.update(name.encode("utf-8") + b"\0" + hashlib.file_digest(file, "sha256").digest())
    sky = scene["lighting"]["sky"]
    with Path(sky["path"]).open("rb") as file:
        actual_sky = hashlib.file_digest(file, "sha256")
    if actual_sky.hexdigest().lower() != sky["sha256"].lower():
        raise ValueError("Environment source no longer matches exported scene")
    digest.update(actual_sky.digest())
    return digest.hexdigest()


def secondary_digest(directory):
    if directory is None:
        return None
    digest = hashlib.sha256()
    for entry in sorted(directory.iterdir()):
        if entry.name not in {"donors.json", "source-bundle.json"} and entry.suffix not in {".bin", ".png", ".rgba16f", ".exr"}:
            continue
        with entry.open("rb") as file:
            digest.update(entry.name.encode("utf-8") + b"\0" + hashlib.file_digest(file, "sha256").digest())
    return digest.hexdigest()


donor_digest = secondary_digest(args.secondary_donors)
for weather in args.weather:
    source = args.fixture / weather
    package_digest = input_digest(source)
    for seed in (17, 83):
        dest = args.output / weather / str(seed)
        dest.mkdir(parents=True, exist_ok=True)
        if args.resume and (dest / "render.json").is_file() and (dest / "reference.exr").is_file():
            old = json.loads((dest / "render.json").read_text())
            if (
                old.get("secondaryWorld") == (str(args.secondary_donors.resolve()) if args.secondary_donors else None)
                and old.get("secondaryInputSHA256") == donor_digest
                and old["samples"] == args.samples
                and old["seed"] == seed
                and old.get("fixtureInputSHA256") == package_digest
                and old.get("spatialCloudControl", False) == args.cloud_spatial
                and old.get("cropPixels") == args.crop_pixels
                and Path(old["fixture"]).resolve() == source.resolve()
            ):
                continue
        command = [
            str(args.blender),
            "-b",
            "-t",
            str(args.threads),
            "--python-exit-code",
            "1",
            "-P",
            str(here / "cycles_reference.py"),
            "--",
            str(source),
            "--seed",
            str(seed),
            "--samples",
            str(args.samples),
            "--threads",
            str(args.threads),
            "--output",
            str(dest),
        ]
        if args.secondary_donors:
            command += ["--secondary-donors", str(args.secondary_donors.resolve())]
        if args.cloud_spatial:
            command.append("--cloud-spatial")
        if args.crop_pixels:
            command += ["--crop-pixels", *map(str, args.crop_pixels)]
        with (dest / "blender.log").open("w") as log:
            subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, check=True)
        if input_digest(source) != package_digest:
            raise ValueError("Fixture package changed during rendering")
        metadata = json.loads((dest / "render.json").read_text())
        if donor_digest != secondary_digest(args.secondary_donors):
            raise ValueError("Secondary scene changed during rendering")
        metadata["secondaryInputSHA256"] = donor_digest
        metadata["fixtureInputSHA256"] = package_digest
        (dest / "render.json").write_text(json.dumps(metadata, indent=2))
        print(weather, seed, json.dumps(metadata), flush=True)
    if args.crop_pixels:
        continue
    command = [
        sys.executable,
        str(here / "compare.py"),
        str(source),
        str(args.output / weather / "17" / "reference.exr"),
        str(args.output / weather / "83" / "reference.exr"),
    ]
    if (source / "albedo.f32").is_file():
        command += ["--albedo", str(source / "albedo.f32"), "--normal", str(source / "normals.f32")]
    if (source / "beauty-linear.f32").is_file():
        command += ["--runtime", str(source / "beauty-linear.f32")]
    subprocess.run(command + ["--output", str(args.output / weather / "metrics.json")], check=True)
    if (source / "beauty-composite.f32").is_file():
        command[command.index("--runtime") + 1] = str(source / "beauty-composite.f32")
        subprocess.run(
            command + ["--output", str(args.output / weather / "composite-metrics.json")], check=True
        )
