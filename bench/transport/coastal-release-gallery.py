"""Publish all 48 native BIOTA views and their provenance from one local camera-matrix run."""
import argparse
import csv
from hashlib import sha256
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def fingerprint(path):
    return sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path, help="Parent directory of matrix/ and references/")
    parser.add_argument("destination", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--sha256", required=True, dest="runtime_sha")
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

    references = list((args.run / "references").glob("*.json"))
    if len(references) != 10:
        raise ValueError("Expected the ten registered longer-settled reference views")
    for path in references:
        measurement = read(path)
        diag = measurement["diagnostics"]
        if (measurement["settleFrames"] != 64 or measurement["errors"] or diag["errors"]
                or measurement["bundle"]["sha256"] != args.runtime_sha
                or diag["commit"] != args.commit or diag["sourceDirty"] is not False
                or path.stem != diag["preset"] + "-" + diag["weather"]):
            raise ValueError(f"Invalid registered reference {path}")
        with Image.open(path.with_suffix(".png")) as frame:
            if frame.size != (1920, 1080):
                raise ValueError(f"Reference dimensions changed for {path}")

    args.destination.mkdir(parents=True, exist_ok=True)
    font = ImageFont.load_default(size=16)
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
                    or not d["frozen"] or d["time"] != 42 or d["quality"] != "high"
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
            "biota-launch-skipper", "lot-aerial-asphalt", "workshop-roof-survey")},
    }
    (args.destination / "build.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
