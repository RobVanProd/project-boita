"""Score the frozen native oak against its two independent Cycles seeds."""

import argparse, csv, hashlib, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from exr import read_exr, layer_rgb
from review import display

READINGS = [
    "albedo",
    "direct",
    "indirect",
    "beauty-opaque",
    "normals",
    "roughness",
    "visibility",
    "ao-on",
    "ao-off",
]
LUMA = np.array([0.2126, 0.7152, 0.0722])
LIGHTS = {"back": "Backlit noon", "front": "Front-lit noon", "overcast": "Overcast"}
FONT = ImageFont.load_default(size=16)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("root", type=Path)
parser.add_argument("media", type=Path)
args = parser.parse_args()
args.media.mkdir(parents=True, exist_ok=True)
rows = []
signatures = {}
transport = Image.new("RGB", (320 * 5, 32 + 207 * 3), "#18211d")
controls = Image.new("RGB", transport.size, "#18211d")
for sheet, heads in [
    (
        transport,
        [
            "Authored composite",
            "Direct",
            "Indirect",
            "Screen AO off",
            "Cycles reference",
        ],
    ),
    (
        controls,
        [
            "Authored bark",
            "Stock bark",
            "18% grey bark",
            "Authored albedo",
            "Directional visibility",
        ],
    ),
]:
    draw = ImageDraw.Draw(sheet)
    for i, head in enumerate(heads):
        draw.text((i * 320 + 7, 6), head, fill="#f1f1e6", font=FONT)


def mesh_audit(spec, file):
    data = np.memmap(file, dtype="<f4", mode="r")
    rows = []
    for mesh in spec["meshes"][:2]:

        def attribute(name):
            a = mesh["attributes"][name]
            start = a["offset"] // 4
            return data[start : start + a["length"]].reshape(-1, 3, a["itemSize"])

        verts, normals, uv = [attribute(k) for k in ("position", "normal", "uv")]
        face = np.cross(verts[:, 1] - verts[:, 0], verts[:, 2] - verts[:, 0])
        area = np.linalg.norm(face, axis=1)
        inverted = np.einsum("ij,ij->i", face, normals.mean(1)) < 0
        u, v = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
        rows.append(
            {
                "part": mesh["name"],
                "triangles": len(face),
                "degenerate": int((area < 1e-9).sum()),
                "collapsedUV": int(
                    (abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]) < 1e-12).sum()
                ),
                "opposingFaceNormal": int(inverted.sum()),
                "opposingAreaFraction": float(area[inverted].sum() / area.sum()),
            }
        )
    return rows


for row, (name, title) in enumerate(LIGHTS.items()):
    src = args.root / name
    meta = json.loads((src / "data.json").read_text())
    package = json.loads((src / "scene.json").read_text())
    seeds = [read_exr(src / f"cycles-{i}/reference.exr") for i in [17, 83]]
    images = [layer_rgb(x, "Combined") for x in seeds]
    mean = (images[0] + images[1]) * 0.5
    neutral_seeds = [
        read_exr(src / f"neutral-cycles-{i}/reference.exr") for i in [17, 83]
    ]
    neutral_images = [layer_rgb(x, "Combined") for x in neutral_seeds]
    ids = [x["transport.Material Index.X"] for x in seeds]
    if any(
        not np.array_equal(
            u["transport.Material Index.X"], v["transport.Material Index.X"]
        )
        for u, v in zip(seeds, neutral_seeds)
    ):
        raise ValueError("Neutral control changed primary IDs")
    assert package["camera"]["world"] == meta["paths"]["mid"]["camera"]
    assert package["audit"]["time"] == 42 and package["audit"]["triangles"] == [
        204268,
        562800,
        2,
    ]

    def read(mode, view):
        return np.fromfile(src / (mode + "-" + view + ".f32"), "<f4").reshape(
            180, 320, 4
        )[:, :, :3]

    def put(sheet, frames):
        y = 32 + row * 207
        draw = ImageDraw.Draw(sheet)
        draw.text((8, y), title, fill="#f1f1e6", font=FONT)
        for i, frame in enumerate(frames):
            sheet.paste(
                Image.fromarray(
                    np.uint8(
                        np.clip(display(frame, meta["exposure"]), 0, 1) * 255 + 0.5
                    )
                ),
                (320 * i, y + 23),
            )

    authored = {k: read("authored", k) for k in READINGS}
    put(
        transport,
        [
            authored["ao-on"],
            authored["direct"],
            authored["indirect"],
            authored["ao-off"],
            mean,
        ],
    )
    put(
        controls,
        [
            authored["ao-on"],
            read("stock", "ao-on"),
            read("neutral", "ao-on"),
            authored["albedo"],
            authored["visibility"],
        ],
    )
    geometry = hashlib.file_digest(
        (src / "geometry.bin").open("rb"), "sha256"
    ).hexdigest()
    signatures[name] = {
        "geometry": geometry,
        "topology": mesh_audit(package, src / "geometry.bin"),
        "bundle": meta["bundle"],
        "camera": package["camera"],
        "lighting": package["lighting"],
        "assets": [
            {k: m[k] for k in ["name", "roughness", "leafThickness", "maps"]}
            for m in package["materials"]
        ],
        "imageHashes": {
            t["filename"]: hashlib.file_digest(
                (src / t["filename"]).open("rb"), "sha256"
            ).hexdigest()
            for t in package["textures"]
        },
    }
    for obj, material in [("wood", 1), ("leaves", 2)]:
        absent = np.fromfile(src / ("without-" + obj + ".f32"), "<f4").reshape(
            180, 320, 4
        )[:, :, :3]
        visible = (authored["albedo"] != absent).any(-1)
        inside = visible & (ids[0] == material) & (ids[1] == material)
        for axis in (0, 1):
            for step in (-1, 1):
                inside &= ids[0] == np.roll(ids[0], step, axis=axis)
        if inside.sum() < 500:
            raise ValueError("Insufficient shared interior " + name + " " + obj)
        avg = lambda a: float(np.mean(a[inside] @ LUMA))
        cy = avg(mean)
        for mode in ["authored", "stock", "neutral"]:
            a = {k: read(mode, k) for k in READINGS}
            ref = neutral_seeds if mode == "neutral" else seeds
            targets = neutral_images if mode == "neutral" else images
            cy = avg((targets[0] + targets[1]) * 0.5)
            seed_delta = abs(avg(targets[0]) - avg(targets[1])) * 0.5
            rows.append(
                {
                    "light": name,
                    "material": obj,
                    "control": mode,
                    "pixels": int(inside.sum()),
                    "albedoY": avg(a["albedo"]),
                    "referenceAlbedoY": avg(layer_rgb(ref[0], "albedo")),
                    "directY": avg(a["direct"]),
                    "indirectY": avg(a["indirect"]),
                    "visibility": avg(a["visibility"]),
                    "AODisabledY": avg(a["ao-off"]),
                    "nativeY": avg(a["ao-on"]),
                    "referenceY": cy,
                    "bias": avg(a["ao-on"]) / cy - 1,
                    "seedHalfDifferenceY": seed_delta,
                }
            )
assert signatures["front"]["geometry"] == signatures["back"]["geometry"]
assert len({v["bundle"] for v in signatures.values()}) == 1
assert len({str(v["imageHashes"]) for v in signatures.values()}) == 1
transport.save(args.media / "oak-light.jpg", quality=93, subsampling=0)
controls.save(args.media / "oak-controls.jpg", quality=93, subsampling=0)
with (args.media / "oak-measurements.csv").open("w", newline="") as f:
    writer = csv.DictWriter(f, fieldnames=rows[0])
    writer.writeheader()
    writer.writerows(rows)
(args.root / "geometry-and-light.json").write_text(json.dumps(signatures, indent=2))
for r in rows:
    if r["material"] == "wood":
        print(
            r["light"],
            r["control"],
            r["pixels"],
            round(r["nativeY"], 5),
            round(r["referenceY"], 5),
            round(r["bias"], 4),
            round(r["seedHalfDifferenceY"], 6),
        )
# Native quality review media are optional for a radiometry-only run.
if all((args.root / light / "motion.json").is_file() for light in LIGHTS):
    w, h = 512, 288
    sheet = Image.new("RGB", (3 * w, 32 + 3 * (h + 24)), "#18211d")
    draw = ImageDraw.Draw(sheet)
    for c, label in enumerate(
        ["Trunk and scaffold attachment", "Mid-distance fork", "Whole crown"]
    ):
        draw.text((c * w + 7, 6), label, fill="#f1f1e6", font=FONT)
    for row, (light, label) in enumerate(LIGHTS.items()):
        y = 32 + row * (24 + h)
        draw.text((8, y), label, fill="#f1f1e6", font=FONT)
        meta = json.loads((args.root / light / "motion.json").read_text())
        assert (meta["nativeWidth"], meta["nativeHeight"]) == (1920, 1080)
        assert meta["bundle"] == signatures[light]["bundle"]
        for c, scale in enumerate(["close", "mid", "crown"]):
            with Image.open(args.root / light / (scale + "-hd.png")) as im:
                assert im.size == (1920, 1080)
                sheet.paste(
                    im.convert("RGB").resize((w, h), Image.Resampling.LANCZOS),
                    (c * w, y + 24),
                )
    sheet.save(args.media / "oak-structure.jpg", quality=94, subsampling=0)

exact = args.root / "back/orbit-exact.ivf"
if exact.is_file():
    import subprocess

    poses = json.loads((args.root / "back/orbit-exact-poses.json").read_text())
    assert len(poses) == 120 and all(
        p["frame"] == i and abs(p["wind"] - 42 - i / 24) < 1e-9
        for i, p in enumerate(poses)
    )
    profile = json.loads((args.root / "back/orbit.json").read_text())
    assert profile["bundle"] == signatures["back"]["bundle"]
    output = args.media / "oak-orbit.webm"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(exact), "-c", "copy", str(output)],
        check=True,
    )
    result = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-count_frames",
            "-show_entries",
            "stream=width,height,nb_read_frames",
            "-of",
            "json",
            str(output),
        ]
    )
    probe = json.loads(result)["streams"][0]
    assert (probe["width"], probe["height"], int(probe["nb_read_frames"])) == (
        1920,
        1080,
        len(poses),
    )
    with (args.media / "oak-orbit.csv").open("w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "frame",
                "simulationSeconds",
                "windSeconds",
                "orbitRadians",
                "captureElapsedSeconds",
                "eyeX",
                "eyeY",
                "eyeZ",
                "targetX",
                "targetY",
                "targetZ",
                "verticalFOV",
            ]
        )
        for p in poses:
            writer.writerow(
                [
                    p["frame"],
                    p["time"],
                    p["wind"],
                    p["angle"],
                    p["elapsed"],
                    *p["eye"],
                    *p["target"],
                    p["fov"],
                ]
            )
