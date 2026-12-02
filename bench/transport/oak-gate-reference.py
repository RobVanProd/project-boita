"""Render fixed registered oak references and optionally resume validated work."""

import argparse
import json
import os
import shutil
import subprocess
from pathlib import Path

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen", type=Path)
p.add_argument("work", type=Path)
p.add_argument("--blender", default=os.getenv("BLENDER_BIN") or shutil.which("blender"))
p.add_argument("--threads", type=int, default=3)
p.add_argument("--lights", nargs="+", default=["back", "front", "overcast"])
p.add_argument("--passes", nargs="+", choices=["coverage", "full"], default=["coverage", "full"])
p.add_argument("--samples", nargs="+", type=int, default=[256])
p.add_argument("--seeds", nargs="+", type=int, default=[17, 83])
a = p.parse_args()
if not a.blender:
    p.error("Blender executable required")
for light in a.lights:
    for mode in a.passes:
        for spp in a.samples:
            for seed in a.seeds:
                target = a.work / light / f"{mode}-{spp}-{seed}"
                target.mkdir(parents=True, exist_ok=True)
                done = target / "render.json"
                if done.exists() and (target / "reference.exr").is_file():
                    info = json.loads(done.read_text())
                    assert info["seed"] == seed and info["samples"] == spp and info["foliageCoverage"] == (mode == "coverage")
                    if mode=="coverage" and not info.get("coverageOpaqueBlack"):
                        raise ValueError(f"Historical Combined/Emission control at {target}. Keep it and use a fresh output directory for the absorber.")
                    continue
                cmd = [a.blender, "-b", "-t", str(a.threads), "--python-exit-code", "1", "-P",
                    str(Path(__file__).with_name("cycles_reference.py").resolve()), "--", str(a.frozen / light),
                    "--output", str(target), "--seed", str(seed), "--samples", str(spp), "--threads", str(a.threads),
                    "--bounces", "8", "--cloud-spatial"]
                if mode == "coverage":
                    cmd.append("--foliage-coverage")
                with (target / "blender.log").open("w", encoding="utf8") as f:
                    subprocess.run(cmd, check=True, stdout=f, stderr=subprocess.STDOUT)
                print(light, mode, spp, seed, flush=True)
