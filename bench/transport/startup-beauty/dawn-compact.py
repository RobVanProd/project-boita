"""Retain native GPU-process CPU slices, clock anchors and eligible labels for offline replay."""
import gzip
import hashlib
import json
import sys
from pathlib import Path

src, dst = map(Path, sys.argv[1:])
with gzip.open(src, "rt", encoding="utf-8") as stream:
    raw=json.load(stream)["traceEvents"]
gpu={e["pid"] for e in raw if e.get("ph")=="M" and e["name"]=="process_name"
     and e["args"].get("name","").lower().replace(" ","") in {"gpu","gpuprocess"}}
if len(gpu)!=1: raise ValueError("A unique GPU process is required")
out=[]
for e in raw:
    meta=e.get("ph")=="M" and e["name"] in {"process_name","thread_name"} and e["pid"] in gpu
    mark=e.get("name") in {"biota-dawn-nav","biota-dawn-end"} and "blink.user_timing" in e.get("cat","")
    native=e["pid"] in gpu and e.get("ph") in {"B","E","X"} and "gpu_work" not in e.get("cat","")
    cache_instant=e["pid"] in gpu and e.get("ph") in {"i","I"} and e.get("name")=="DawnCachingInterface::CacheHit"
    if meta or mark or native or cache_instant:
        item={k:e[k] for k in ("pid","tid","ph","name","cat","ts","dur","tts","tdur") if k in e}
        args=e.get("args",{})
        item["args"]={k:args[k] for k in ("label","bytes","name") if k in args}
        if isinstance(args.get("debug"),dict) and "label" in args["debug"]:
            item["args"]["debug"]={"label":args["debug"]["label"]}
        out.append(item)
dst.write_bytes(gzip.compress(json.dumps({"traceEvents":out},separators=(",",":")).encode(),mtime=0))
print(json.dumps({"originalSha256":hashlib.sha256(src.read_bytes()).hexdigest(),
                  "originalBytes":src.stat().st_size,"originalEvents":len(raw),
                  "compactSha256":hashlib.sha256(dst.read_bytes()).hexdigest(),
                  "compactBytes":dst.stat().st_size,"compactEvents":len(out)},indent=2))
