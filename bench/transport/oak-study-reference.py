"""Render independently seeded physical references for the registered photographed oak controls."""

from pathlib import Path
import argparse, json, os, shutil, subprocess

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("root", type=Path)
p.add_argument("--blender", default=os.getenv("BLENDER_BIN") or shutil.which("blender"))
p.add_argument("--threads", type=int, default=5)
p.add_argument("--samples", type=int, default=48)
p.add_argument(
    "--materials",
    nargs="+",
    choices=["authored", "neutral"],
    default=["authored", "neutral"],
)
args = p.parse_args()
if not args.blender:
    p.error("Pass --blender or put Blender on PATH.")
for light in ["back", "front", "overcast"]:
    case = args.root / light
    for mode in args.materials:
        source = case
        if mode == "neutral":
            source = case / "neutral-fixture"
            source.mkdir(exist_ok=True)
            doc = json.loads((case / "scene.json").read_text())
            bark = doc["materials"][doc["meshes"][0]["material"]]
            if doc["meshes"][0]["name"] != "Coastal live oak: wood":
                raise ValueError("Bark registration changed")
            bark.update(
                name="Oak study | neutral diffuse bark",
                color=[0.18, 0.18, 0.18],
                roughness=1,
                metalness=0,
                vertexColors=False,
            )
            bark["maps"] = {key: None for key in bark["maps"]}
            (source / "scene.json").write_text(json.dumps(doc))
            for name in ["geometry.bin", *(t["filename"] for t in doc["textures"])]:
                dest = source / name
                if dest.exists():
                    if not os.path.samefile(case / name, dest):
                        shutil.copyfile(case / name, dest)
                else:
                    try:
                        os.link(case / name, dest)
                    except OSError:
                        shutil.copyfile(case / name, dest)
        for seed in [17, 83]:
            dest = case / (
                ("cycles" if mode == "authored" else "neutral-cycles") + "-" + str(seed)
            )
            dest.mkdir(exist_ok=True)
            with (dest / "blender.log").open("w") as log:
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
                        str(source),
                        "--output",
                        str(dest),
                        "--seed",
                        str(seed),
                        "--samples",
                        str(args.samples),
                        "--threads",
                        str(args.threads),
                        "--bounces",
                        "8",
                        "--cloud-spatial",
                    ],
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    check=True,
                )
            meta = json.loads((dest / "render.json").read_text())
            assert (
                meta["samples"] == args.samples
                and meta["seed"] == seed
                and meta["triangles"] == sum(json.loads((source / "scene.json").read_text())["audit"]["triangles"])
            )
            print(light, mode, seed, meta["seconds"], flush=True)
