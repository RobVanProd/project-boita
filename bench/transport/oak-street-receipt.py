"""Verify the field, private fleet, and registered oak identity of a street export."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("export",type=Path)
p.add_argument("checkout",type=Path)
p.add_argument("output",type=Path)
a=p.parse_args()
def sha(data): return hashlib.sha256(data).hexdigest()
def package_digest(directory):
    total=hashlib.sha256()
    for file in sorted(directory.iterdir(),key=lambda f:f.name):
        if not file.is_file() or file.name=="content-digest.json":continue
        with file.open('rb') as stream: d=hashlib.file_digest(stream,'sha256').hexdigest()
        total.update((file.name+" "+d+"\n").encode())
    return total.hexdigest()
d=json.loads((a.export/"donors.json").read_text(encoding="utf-8-sig")); source=d["provenance"]
compressed=(a.checkout/"public/assets/lighting/coastal-irradiance.bin.gz").read_bytes()
field={"compressedSHA256":sha(compressed),"decodedSHA256":sha(gzip.decompress(compressed))}
if source["fieldSHA256"] not in field.values() or not d["exact"] or source["sourceDirty"]:
    raise ValueError("Release field, source cleanliness or donor mode differs")
fleet={p.name for p in (a.checkout/"public/assets/vehicles/city-sample").glob("*.glb")}
loaded={Path(p).name for p in source["resources"] if p.endswith(".glb")}
if loaded!=fleet:raise ValueError(f"Private fleet source mismatch. Missing {fleet-loaded}, unexpected {loaded-fleet}")
parts={o["stationPart"]:o for o in d["objects"] if o.get("stationPart")}
if len(parts)!=2 or any(o["name"]!="Coastal live oak: "+part for part,o in parts.items()):
    raise ValueError("Expected the ordinary station wood and sprig donors")
if d["warnings"]:raise ValueError(d["warnings"])
report={"source":source, "worldTime":d["time"],"weather":d["weather"],"wind":d["wind"],"field":field,
        "bundle":json.loads((a.export/"source-bundle.json").read_text(encoding="utf-8-sig")),"sourceManifestSHA256":sha((a.export/"donors.json").read_bytes()),
        "objects":len(d["objects"]),"geometries":len(d["geometries"]),"materials":len(d["materials"]),"textures":len(d["textures"]),
        "station":{k:{"name":o["name"],"object":o["id"],"geometry":o["geometry"],"materials":o["materials"]} for k,o in parts.items()},
        "excludedRoots":[r for r in d["excluded"] if "meshes" in r],"exportBytes":sum(f.stat().st_size for f in a.export.iterdir() if f.is_file())}
report['contentSHA256']=package_digest(a.export)
a.output.parent.mkdir(parents=True,exist_ok=True)
a.output.write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
