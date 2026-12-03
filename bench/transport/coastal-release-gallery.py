"""Publish all 48 native BIOTA views and their provenance from one local camera-matrix run."""
import argparse
import csv
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from PIL import Image, ImageDraw, ImageFont


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def fingerprint(path):
    return sha256(path.read_bytes()).hexdigest()


def publish_motion(run, destination, commit, bundle):
    receipt = read(run / "motion" / "holdouts.json")
    control = receipt["standard"]["V4-noon"]["diagnostics"]
    if (
        receipt["bundle"] != bundle
        or control["commit"] != commit
        or control["sourceDirty"] is not False
        or control["backend"] != "webgpu"
        or control["adapter"]["vendor"] != "amd"
        or control["adapter"]["architecture"] != "rdna-3"
    ):
        raise ValueError("Motion controls come from a different release")
    destination.mkdir(exist_ok=True)
    result = {
        "sourceCommit": commit,
        "bundleSHA256": bundle,
        "cameraRecipe": receipt["recipe"],
        "windows": {},
    }
    for key in ("V2-noon", "V0-night", "stern-turn"):
        record = receipt["motion"][key]
        raw = run / "motion" / (key + ".webm")
        if fingerprint(raw) != record["sha256"]:
            raise ValueError("Recording digest changed for " + key)
        adapter = record["adapter"] if key == "stern-turn" else record["hardware"]
        if adapter["vendor"] != "amd" or adapter["architecture"] != "rdna-3":
            raise ValueError("Wrong adapter for " + key)
        times = (
            [sample[0] for sample in record["samples"]]
            if key == "stern-turn"
            else record["times"]
        )
        if (
            len(times) < 60
            or times[-1] - times[0] < 5700
            or times[-1] - times[0] > 6500
            or any(b <= a for a, b in zip(times, times[1:]))
        ):
            raise ValueError("Incomplete wall-time window for " + key)
        playable = destination / (key + ".mp4")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(raw),
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "20",
                "-pix_fmt",
                "yuv420p",
                "-fps_mode",
                "vfr",
                "-movflags",
                "+faststart",
                str(playable),
            ],
            check=True,
        )
        stream = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=width,height,duration,nb_frames",
                    "-of",
                    "json",
                    str(playable),
                ]
            )
        )["streams"][0]
        if [stream["width"], stream["height"]] != [1920, 1080] or int(
            stream["nb_frames"]
        ) < 60:
            raise ValueError("Native-raster recording check failed for " + key)
        result["windows"][key] = {
            "raw": record,
            "playable": {
                "sha256": fingerprint(playable),
                "frames": int(stream["nb_frames"]),
                "width": stream["width"],
                "height": stream["height"],
                "durationSeconds": float(stream["duration"]),
            },
        }
    (destination / "recordings.json").write_text(
        json.dumps(result, separators=(",", ":")) + "\n", encoding="utf8"
    )


def compare_releases(previous, current, settings):
    old = read(previous / "build.json")
    for key in ("nativeSize", "profile", "frozenSeconds", "settleFrames"):
        if old[key] != settings[key]:
            raise ValueError(f"Different comparison settings for {key}")
    if old["bundle"]["sha256"] == settings["bundle"]["sha256"]:
        raise ValueError("Both releases use the same renderer bundle")
    views = [
        ("V0-night", "Night road"),
        ("V4-noon", "Launch and seabed"),
        ("V7-noon", "Windshield"),
    ]
    width, height, bar = 640, 360, 28
    sheet = Image.new("RGB", (2 * width + 4, len(views) * (height + bar)), "#172321")
    draw = ImageDraw.Draw(sheet)
    for row, (case, label) in enumerate(views):
        for column, (folder, revision) in enumerate(
            [(previous, old["sourceCommit"]), (current, settings["sourceCommit"])]
        ):
            with Image.open(folder / (case + ".webp")) as frame:
                if frame.size != (1920, 1080):
                    raise ValueError(f"Unexpected raster for {case}")
                x, y = column * (width + 4), row * (bar + height)
                sheet.paste(
                    frame.resize((width, height), Image.Resampling.LANCZOS),
                    (x, y + bar),
                )
                draw.text(
                    (x + 7, y + 4),
                    f"{label} / {case} / {revision[:7]}",
                    font=ImageFont.load_default(size=18),
                    fill="white",
                )
    sheet.save(current / "paired-releases.jpg", quality=91, subsampling=0)
    return {
        "priorSource": old["sourceCommit"],
        "priorBundle": old["bundle"]["sha256"],
        "cases": [case for case, _ in views],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path, help="Parent directory of matrix/ and references/")
    parser.add_argument("destination", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--sha256", required=True, dest="runtime_sha")
    parser.add_argument("--with-motion", action="store_true", help="Verify and publish the three registered native motion controls")
    parser.add_argument("--compare-gallery",type=Path,help="Published earlier matrix with matching capture settings")
    args = parser.parse_args()

    directory = args.run / "matrix"
    matrix = read(directory / "matrix.json")
    presets = read(Path(__file__).resolve().parents[1] / "presets.json")["presets"]
    weather = ["noon", "sunset", "dusk", "night", "overcast", "wet"]
    cases = {(p["id"], light) for p in presets for light in weather}
    observed = [(row["preset"], row["weather"]) for row in matrix["records"]]
    if (matrix["status"] != "CAPTURED" or matrix["bundle"]["sha256"] != args.runtime_sha
            or len(observed) != len(cases) or set(observed) != cases
            or any(row["status"] != "CAPTURED" for row in matrix["records"])):
        raise ValueError("Native release matrix is incomplete or has the wrong source")
    required = set(matrix["assetSha256"])
    if not required or any(set(matrix["assetResponses"][light]) != required for light in weather):
        raise ValueError("A required runtime input was missing in a weather condition")

    references = [
        "V0-sunset",
        "V0-dusk",
        "V0-night",
        "V1-noon",
        "V2-noon",
        "V3-noon",
        "V4-noon",
        "V4-night",
        "V7-noon",
        "V7-sunset",
    ]
    if {p.stem for p in (args.run / "references").glob("*.json")} != set(references):
        raise ValueError("Expected the ten registered longer-settled reference views")

    args.destination.mkdir(parents=True, exist_ok=True)
    font = ImageFont.load_default(size=16)
    reference_output = args.destination / "references"
    reference_output.mkdir(exist_ok=True)
    ref_sheet = Image.new("RGB", (5 * 260, 2 * 170), "#172321")
    ref_draw = ImageDraw.Draw(ref_sheet)
    ref_table = []
    for i, case in enumerate(references):
        path = args.run / "references" / (case + ".json")
        measurement = read(path)
        diag = measurement["diagnostics"]
        if (
            measurement["settleFrames"] != 64
            or measurement["errors"]
            or any(diag[key] for key in ("errors", "assetErrors", "geometryErrors"))
            or measurement["bundle"]["sha256"] != args.runtime_sha
            or diag["commit"] != args.commit
            or diag["sourceDirty"] is not False
            or not diag["ready"]
            or not diag["frozen"]
            or diag["time"] != 42
            or diag["quality"] != "high"
            or diag["seed"] != 20261201
            or diag["backend"] != "webgpu"
            or diag["adapter"].get("isFallbackAdapter")
            or diag["adapter"]["vendor"] != "amd"
            or diag["adapter"]["architecture"] != "rdna-3"
            or any(
                (diag[key]["width"], diag[key]["height"]) != (1920, 1080)
                for key in ("outputResolution", "internalResolution")
            )
            or case != diag["preset"] + "-" + diag["weather"]
            or measurement["case"] != case
        ):
            raise ValueError(f"Invalid registered reference {path}")
        native = path.with_suffix(".png")
        with Image.open(native) as frame:
            if frame.size != (1920, 1080):
                raise ValueError(f"Reference dimensions changed for {path}")
            picture = frame.convert("RGB")
        output = reference_output / (case + ".webp")
        picture.save(output, "WEBP", quality=87, method=4)
        x, y = (i % 5) * 260, (i // 5) * 170
        ref_draw.text((x + 3, y + 1), case, font=font, fill="white")
        ref_sheet.paste(
            picture.resize((256, 144), Image.Resampling.LANCZOS), (x, y + 22)
        )
        ref_table.append(
            {
                "case": case,
                "nativePngSHA256": fingerprint(native),
                "webpSHA256": fingerprint(output),
                "settleFrames": 64,
            }
        )
    if len({row["nativePngSHA256"] for row in ref_table}) != len(references):
        raise ValueError("Duplicated longer-settled frame")
    ref_sheet.save(reference_output / "overview.jpg", quality=92, subsampling=0)
    with (reference_output / "frames.csv").open(
        "w", newline="", encoding="utf8"
    ) as target:
        writer = csv.DictWriter(target, fieldnames=ref_table[0].keys())
        writer.writeheader()
        writer.writerows(ref_table)
    sheet = Image.new("RGB", (6 * 260, len(presets) * 170), "#172321")
    draw = ImageDraw.Draw(sheet)
    table = []
    for row, preset in enumerate(presets):
        for col, light in enumerate(weather):
            case = preset["id"] + "-" + light
            path = directory / (case + ".png")
            metadata = read(directory / (case + ".json"))
            d = metadata["diagnostics"]
            adapter = d["adapter"]
            if (d["commit"] != args.commit or d["sourceDirty"] is not False or not d["ready"]
                    or d["backend"] != "webgpu" or adapter.get("isFallbackAdapter")
                    or adapter["vendor"] != "amd" or adapter["architecture"] != "rdna-3"
                    or not d["frozen"] or d["time"] != 42 or d["quality"] != "high" or d["seed"] != 20261201
                    or any(d[key] for key in ("assetErrors", "geometryErrors", "errors"))
                    or metadata["errors"] or metadata["settleFrames"] != 12
                    or case != d["preset"] + "-" + d["weather"] or metadata["case"] != case):
                raise ValueError(f"Production settings or diagnostics failed for {case}")
            if any((d[key]["width"], d[key]["height"]) != (1920, 1080)
                   for key in ("outputResolution", "internalResolution")):
                raise ValueError(f"Unsupported render dimensions for {case}")
            with Image.open(path) as frame:
                if frame.size != (1920, 1080):
                    raise ValueError(f"Unexpected raster for {case}")
                picture = frame.convert("RGB")
            preview = picture.resize((256, 144), Image.Resampling.LANCZOS)
            histogram = preview.convert("L").histogram()
            cumulative = []
            count = 0
            for samples in histogram:
                count += samples
                cumulative.append(count)
            p03, p97, p99 = (next(i for i, n in enumerate(cumulative) if n >= count * p)
                        for p in (0.03, 0.97, 0.99))
            # Across open water at night the illuminated subject can occupy under 3%.
            if p99 - p03 < 8 or sum(bool(n) for n in histogram) < 16:
                raise ValueError(f"Unresolved or blank capture {case}")
            assets = {record["id"]: record for record in d["assets"]}
            launch = assets.get("biota-working-launch-v1", {})
            if (launch.get("version") != "2" or launch.get("count") != 1
                    or assets.get("biota-launch-skipper", {}).get("count") != 1
                    or assets.get("lot-aerial-asphalt", {}).get("version") != "3-site-registered"
                    or "workshop-roof-survey" not in assets):
                raise ValueError(f"Launch, operator or surveyed service yard missing in {case}")
            fleet = {a["id"]: a["count"] for a in d["assets"] if a["id"].startswith("city-sample-city-")}
            drivers = sum(a["count"] for a in d["assets"] if a["id"] == "city-sample-traffic-drivers")
            if len(fleet) != 5 or sum(fleet.values()) != 10 or drivers != 6:
                raise ValueError(f"Installed fleet did not realize its placements in {case}")

            image_file = args.destination / (case + ".webp")
            picture.save(image_file, "WEBP", quality=87, method=4)
            left, top = col * 260, row * 170
            sheet.paste(preview, (left, top + 22))
            draw.text((left + 4, top + 1), f"{preset['id']} · {light.capitalize()}", font=font, fill="white")
            table.append(dict(camera=preset["id"], weather=light, nativePngSHA256=fingerprint(path),
                              webpSHA256=fingerprint(image_file), p03=p03, p97=p97, p99=p99,
                              cityVehicles=sum(fleet.values()), trafficDrivers=drivers))
    if len({c["nativePngSHA256"] for c in table}) != len(cases):
        raise ValueError("Duplicated native frame")
    sheet.save(args.destination / "overview.jpg", quality=93, subsampling=0)
    with (args.destination / "frames.csv").open("w", newline="", encoding="utf8") as target:
        writer = csv.DictWriter(target, fieldnames=table[0].keys())
        writer.writeheader()
        writer.writerows(table)
    result = {
        "sourceCommit": args.commit, "sourceDirty": False, "bundle": matrix["bundle"],
        "adapter": adapter, "cases": len(table), "nativeSize": [1920, 1080], "profile": "high",
        "frozenSeconds": 42, "settleFrames": 12, "registeredReferenceViews": len(references),
        "registeredReferenceSettleFrames": 64, "publishedEncoding": "WebP quality 87",
        "started": matrix["started"], "completed": matrix["completed"],
        "assetSha256": matrix["assetSha256"], "fleet": fleet, "trafficDrivers": drivers,
        "sceneAssets": {name: assets[name] for name in ("biota-working-launch-v1",
            "biota-launch-skipper", "lot-aerial-asphalt", "workshop-roof-survey",
            "coast_rocks_05","rock_07","rock_09") if name in assets},
    }
    if args.with_motion:
        publish_motion(args.run,args.destination/"motion",args.commit,args.runtime_sha)
        result["registeredMotionWindows"] = ["V2-noon","V0-night","stern-turn"]
    if args.compare_gallery:
        result["pairedComparison"] = compare_releases(args.compare_gallery,args.destination,result)
    (args.destination / "build.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
