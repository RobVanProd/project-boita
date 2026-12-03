"""Compare matched ordinary fill / warm controls separately from their instrumented receipts."""
import gzip
import json
from pathlib import Path
import sys


def load(root):
    def read_bytes(name):
        with gzip.open(root / (name + ".json.gz")) as f:
            return json.load(f)
    fill, warm, trace = (read_bytes(key) for key in ["fill", "plain", "trace"])
    br = json.loads((root / "breakdown.json").read_text(encoding="utf-8-sig"))
    groups = json.loads((root / "textures.json").read_text(encoding="utf-8-sig"))["groups"]
    ao = next(v for v in groups if v["label"] == "Occlusion.jpg")
    return {
        "commit": warm["release"], "digest": warm["sha256"], "browser": warm["browser"],
        "plain": {k: {"readyMs": r["ready"],"bytes":r["networkBytes"],"first24MaxMs":max(v["intervalMs"] for v in r["first24"]),"stagesMs":{m["name"]: m["end"]-m["start"] for m in r["stages"]}} for k,r in [("fill",fill),("warm",warm)]},
        "traced": {"readyMs":trace["ready"],"firstBeautyMs":br["cpu"]["firstValidatedMs"],
                   "beforeFenceMs":br["cpu"]["beforeFenceMs"],"fenceWaitMs":br["cpu"]["postFenceWaitMs"],
                   "timestampedPasses":br["gpu"]["passes"],"gpuPassUnionMs":br["gpu"]["passUnionMs"],"gpuSpanMs":br["gpu"]["spanMs"],
                   "submissions":br["cpu"]["commandBufferSubmissions"],"externalCopies":br["cpu"]["recordedApiFamilies"]["copyExternalImageToTexture"],
                   "ao":ao,"mipPasses":sum(g["mipPasses"] for g in groups),"textureAllocations":br["cpu"]["recordedApiFamilies"]["createTexture"],
                   "pipelineCreates":br["cpu"]["recordedApiFamilies"]["createRenderPipeline"]["calls"]}
    }


a,b = (load(Path(i)) for i in sys.argv[1:3])
assert a["browser"] == b["browser"]
print(json.dumps({"baseline":a,"candidate":b,"timingDeltaMs":{k:b["plain"][k]["readyMs"]-a["plain"][k]["readyMs"] for k in ["fill","warm"]}},indent=2))
