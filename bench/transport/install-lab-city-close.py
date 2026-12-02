"""Install the complete City close-detail rig made by import-city-close.py into the optional lab."""

import argparse
import hashlib
import json
import struct
from pathlib import Path
from tempfile import TemporaryDirectory


def read_glb(data):
    magic, version, size, json_size, kind = struct.unpack_from("<4sIII4s", data)
    if (magic, version, size, kind) != (b"glTF", 2, len(data), b"JSON"):
        raise ValueError("Expected an embedded glTF 2.0 binary")
    return json.loads(data[20 : 20 + json_size])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "shell",
        type=Path,
        help="Complete city-04-close-shell.glb under the importer work directory",
    )
    parser.add_argument("output", type=Path, help="Private lab vehicle directory")
    parser.add_argument(
        "--fleet",
        type=Path,
        default=Path("public/assets/vehicles/city-sample"),
        help="Installed City fleet directory",
    )
    args = parser.parse_args()
    records = json.loads((args.fleet / "manifest.json").read_text(encoding="utf-8"))
    base = next(r for r in records["vehicles"] if r["id"] == "city-04")
    original = (args.fleet / base["file"]).read_bytes()
    if hashlib.sha256(original).hexdigest() != base["sha256"]:
        raise ValueError("City fleet pickup disagrees with its manifest")
    original = read_glb(original)
    data = args.shell.read_bytes()
    detail = read_glb(data)
    for key in ["nodes", "scenes", "scene", "materials", "textures"]:
        if detail.get(key) != original.get(key):
            raise ValueError(f"The full close rig must preserve the original {key}")
    triangles = 0
    sections = []
    for mesh in detail["meshes"]:
        for primitive in mesh["primitives"]:
            count = detail["accessors"][primitive["indices"]]["count"] // 3
            triangles += count
            sections.append((detail["materials"][primitive["material"]]["name"], count))
    for name, count in [
        ("MI_vehTruck_vehicle04_1_m_veh_carpaint", 101060),
        ("MI_vehTruck_vehicle04_2_m_veh_metal_chrome", 8616),
    ]:
        if sections.count((name, count)) != 1:
            raise ValueError(f"Missing unique close-detail section {name}")
    sha = hashlib.sha256(data).hexdigest()
    entry = dict(
        base,
        file="city-close.glb",
        bytes=len(data),
        sha256=sha,
        triangles=triangles,
        modifiedSections=["paint", "chrome"],
    )
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = args.output / "manifest.json"
    entries = (
        json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
    )
    entries["city-close"] = entry
    with TemporaryDirectory(dir=args.output) as directory:
        tmp = Path(directory)
        (tmp / "city-close.glb").write_bytes(data)
        (tmp / "manifest.json").write_text(
            json.dumps(entries, indent=2) + "\n", encoding="utf-8"
        )
        (tmp / "city-close.glb").replace(args.output / "city-close.glb")
        (tmp / "manifest.json").replace(manifest)
    print(
        f"Installed the full close-detail rig, {triangles:,} triangles; SHA-256 {sha}"
    )


if __name__ == "__main__":
    main()
