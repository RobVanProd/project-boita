"""Select three exterior blades without measuring light; trace sky-only and full Cycles controls."""

import argparse, json, os, shutil, subprocess
from pathlib import Path
import numpy as np

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("frozen", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument(
    "--blender", default=os.getenv("BLENDER_BIN") or shutil.which("blender")
)
parser.add_argument("--threads", type=int, default=4)
parser.add_argument("--samples", type=int, default=64)
parser.add_argument("--prepare-only", action="store_true")
parser.add_argument("--no-blade-cameras", action="store_true", help="Measure registered bark views; folded photo sprays are not individual blades")
args = parser.parse_args()


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True).clip(1e-12)


def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))


def store(p, v):
    p.write_text(json.dumps(v, indent=2) + "\n", encoding="utf8")


work = []
for lighting in ["back", "front", "overcast"]:
    src = args.frozen / lighting
    spec = read(src / "scene.json")
    out = args.output / lighting
    out.mkdir(exist_ok=True, parents=True)
    work.append((src, out, "mid", spec["camera"], True))
    if lighting == "back" and args.no_blade_cameras:
        store(out / "leaves.json", [])
    if lighting != "back" or args.no_blade_cameras:
        continue
    mesh = spec["meshes"][1]
    a = mesh["attributes"]["position"]
    verts = np.memmap(
        src / "geometry.bin",
        dtype="<f4",
        mode="r",
        offset=a["offset"],
        shape=(a["length"] // 18, 6, 3),
    )
    centers = verts.mean(1)
    normals = unit(np.cross(verts[:, 1] - verts[:, 0], verts[:, 2] - verts[:, 0]))
    root = np.asarray(spec["audit"]["root"])
    selected = []
    for k, (az, height) in enumerate([(0.65, 0.65), (2.8, 0.48), (-1.38, 0.56)]):
        outward = unit(np.array([np.cos(az), 0.12, np.sin(az)]))
        heightY = root[1] + height * (centers[:, 1].max() - root[1])
        eligible = (abs(centers[:, 1] - heightY) < 1.2) & (
            abs(normals @ outward) > 0.58
        )
        blade = int(np.argmax(np.where(eligible, (centers - root) @ outward, -1e8)))
        normal = normals[blade].astype(float)
        if normal @ outward < 0:
            normal = -normal
        target = centers[blade].astype(float)
        eye = target + normal * 0.185
        up = np.array([0, 1.0, 0])
        right = unit(np.cross(up, normal))
        up = unit(np.cross(normal, right))
        world = np.eye(4)
        world[:3, 0] = right
        world[:3, 1] = up
        world[:3, 2] = normal
        world[:3, 3] = eye
        camera = {**spec["camera"], "world": world.T.ravel().tolist()}
        selected.append(
            {
                "name": f"leaf-{k + 1}",
                "blade": blade,
                "triangles": verts[blade].tolist(),
                "camera": camera,
            }
        )
        work.append((src, out, f"leaf-{k + 1}", camera, False))
    store(out / "leaves.json", selected)

for src, out, view, camera, prior_full in work:
    for mode in ["sky"] if prior_full else ["full", "sky"]:
        fixture = out / (view + "-" + mode + "-fixture")
        fixture.mkdir(exist_ok=True)
        spec = read(src / "scene.json")
        spec["camera"] = camera
        if mode == "sky":
            spec["lighting"]["sun"]["irradiance"] = 0
        store(fixture / "scene.json", spec)
        for filename in ["geometry.bin", *(t["filename"] for t in spec["textures"])]:
            dest = fixture / filename
            if not dest.exists():
                try:
                    os.link(src / filename, dest)
                except OSError:
                    shutil.copyfile(src / filename, dest)
        if args.prepare_only:
            continue
        if not args.blender:
            parser.error("Provide --blender or add Blender to PATH.")
        for seed in (17, 83):
            target = out / (view + "-" + mode + "-" + str(seed))
            target.mkdir(exist_ok=True)
            with (target / "blender.log").open("w", encoding="utf8") as f:
                subprocess.run(
                    [
                        args.blender,
                        "-b",
                        "-t",
                        str(args.threads),
                        "--python-exit-code",
                        "1",
                        "-P",
                        str(Path(__file__).with_name("cycles_reference.py").resolve()),
                        "--",
                        str(fixture),
                        "--output",
                        str(target),
                        "--samples",
                        str(args.samples),
                        "--seed",
                        str(seed),
                        "--threads",
                        str(args.threads),
                        "--bounces",
                        "8",
                        "--cloud-spatial",
                    ],
                    check=True,
                    stdout=f,
                    stderr=subprocess.STDOUT,
                )
            r = read(target / "render.json")
            assert (
                r["seed"] == seed
                and r["samples"] == args.samples
                and r["triangles"] == sum(spec["audit"]["triangles"])
            )
            print(out.name, view, mode, seed, round(r["seconds"], 2), flush=True)
