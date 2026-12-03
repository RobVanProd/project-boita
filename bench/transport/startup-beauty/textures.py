"""Group the trace's actual external uploads and mip render targets, retaining unknown names."""
from collections import defaultdict
from pathlib import Path
import gzip
import hashlib
import json
import sys

folder = Path(sys.argv[1])
car_dir = Path(sys.argv[2]) / "public/assets/vehicles/carconcept"
r = json.load(gzip.open(folder / "trace.json.gz"))["trace"]
first = r["firstDraw"][0]
stop = r["fences"][1]["start"]
groups = defaultdict(lambda: {"uploads": 0, "bytes": 0, "externalApiMs": 0, "mipPasses": 0})
for call in r["calls"]:
    if first["start"] <= call["t"] <= stop and call["method"] == "copyExternalImageToTexture":
        item = groups[call["label"], tuple(call["size"][:2])]
        item["uploads"] += 1
        item["bytes"] += call["bytes"]
        item["externalApiMs"] += call["end"] - call["t"]
for p in r["passes"]:
    if first["start"] <= p["t"] <= stop and p["encoder"] == "mipmapEncoder":
        a = p["colors"][0]
        groups[a["texture"], tuple(a["size"][:2])]["mipPasses"] += 1
doc = json.loads((car_dir / "CarConcept.gltf").read_text())
index = next(i for i, t in enumerate(doc["textures"]) if doc["images"][t["source"]]["uri"] == "Occlusion.jpg")
refs = [{"material": m.get("name"), **m["occlusionTexture"]} for m in doc["materials"] if m.get("occlusionTexture",{}).get("index")==index]
group_rows = [{"label": k[0], "dimensions": list(k[1]), **v} for k,v in sorted(groups.items(), key=lambda x:-x[1]["bytes"])]
print(json.dumps({"groups":group_rows,"carConcept":{"texture":index,"sampler":doc["samplers"][doc["textures"][index]["sampler"]],"materials":refs,"fileBytes":(car_dir/"Occlusion.jpg").stat().st_size,"sha256":hashlib.sha256((car_dir/"Occlusion.jpg").read_bytes()).hexdigest()}}, indent=2))
