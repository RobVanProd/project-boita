"""Register the extra quarter-turn camera without altering the three archived specimens."""
import argparse, json, os, shutil
from pathlib import Path
import numpy as np

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen",type=Path)
p.add_argument("output",type=Path)
a=p.parse_args()
for light in ("back","front","overcast","quarter"):
    src=a.frozen/("back" if light=="quarter" else light)
    out=a.output/light
    out.mkdir(parents=True,exist_ok=True)
    spec=json.loads((src/"scene.json").read_text(encoding="utf8"))
    if light=="quarter":
        root=np.asarray(spec["audit"]["root"])
        # Positive 90 degrees about Three's +Y at the planted root.
        turn=np.array([[0,0,1],[0,1,0],[-1,0,0]])
        matrix=np.asarray(spec["camera"]["world"]).reshape(4,4).T.copy()
        matrix[:3,:3]=turn@matrix[:3,:3]
        matrix[:3,3]=root+turn@(matrix[:3,3]-root)
        spec["camera"]["world"]=matrix.T.ravel().tolist()
    (out/"scene.json").write_text(json.dumps(spec, separators=(",",":")),encoding="utf8")
    for name in ["data.json","geometry.bin",*(t["filename"] for t in spec["textures"])]:
        target=out/name
        if not target.exists():
            try: os.link(src/name,target)
            except OSError: shutil.copyfile(src/name,target)
